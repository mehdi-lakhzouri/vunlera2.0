import {
  type Browser,
  type CDPSession,
  chromium,
  type Page,
} from 'playwright-core';
import { ORIGIN } from './test-env';

/** An installed browser: nothing is downloaded. */
const CHANNEL =
  process.env.TEST_BROWSER_CHANNEL ??
  (process.platform === 'win32' ? 'msedge' : 'chrome');

/** What the frontend has to do, with the browser's own WebAuthn functions. */
const frontend = (api: string) => `<!doctype html><script>
  async function call(path, body) {
    const res = await fetch('${api}/api/v1' + path, {
      method: body ? 'POST' : 'GET',
      credentials: 'include',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body && JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  }
  async function createPasskey() {
    const { body } = await call('/auth/passkey/generate-register-options');
    const publicKey = PublicKeyCredential.parseCreationOptionsFromJSON(body);
    const credential = await navigator.credentials.create({ publicKey });
    const response = credential.toJSON();
    return call('/auth/passkey/verify-registration', { response, name: 'Key' });
  }
  const authenticationOptions = async () =>
    (await call('/auth/passkey/generate-authenticate-options')).body;
  async function assertion(options) {
    const publicKey = PublicKeyCredential.parseRequestOptionsFromJSON(options);
    return (await navigator.credentials.get({ publicKey })).toJSON();
  }
  const sendAssertion = (response) =>
    call('/auth/passkey/verify-authentication', { response });
  const signInWithPasskey = async () =>
    sendAssertion(await assertion(await authenticationOptions()));
</script>`;

export interface Answer {
  status: number;
  body: Record<string, unknown>;
}

/** A page of the frontend, in a real browser with a virtual authenticator. */
export class BrowserPage {
  private constructor(
    private readonly browser: Browser,
    private readonly page: Page,
    private readonly cdp: CDPSession,
    private readonly authenticatorId: string,
  ) {}

  static async open(api: string): Promise<BrowserPage> {
    const browser = await chromium.launch({ channel: CHANNEL });
    const page = await browser.newPage();
    // The browser takes the page below for a public site calling this computer.
    await page.context().grantPermissions(['local-network-access']);
    // Any origin serves the same page. The API itself is really called.
    await page.route(
      (url) => url.origin !== api,
      (route) =>
        route.fulfill({ contentType: 'text/html', body: frontend(api) }),
    );
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    const { authenticatorId } = await cdp.send(
      'WebAuthn.addVirtualAuthenticator',
      {
        options: {
          protocol: 'ctap2',
          transport: 'internal',
          hasResidentKey: true,
          hasUserVerification: true,
          isUserVerified: true,
        },
      },
    );
    const opened = new BrowserPage(browser, page, cdp, authenticatorId);
    await opened.visit(ORIGIN);
    return opened;
  }

  async visit(origin: string): Promise<void> {
    await this.page.goto(origin);
  }

  /** Runs a function of the page above. */
  run<T = Answer>(name: string, ...args: unknown[]): Promise<T> {
    const list = args.map((arg) => JSON.stringify(arg)).join(', ');
    return this.page.evaluate<T>(`${name}(${list})`);
  }

  /** Whether the PIN or the biometrics succeed. */
  async verifiesUser(isUserVerified: boolean): Promise<void> {
    const { authenticatorId } = this;
    await this.cdp.send('WebAuthn.setUserVerified', {
      authenticatorId,
      isUserVerified,
    });
  }

  async forgetCookies(): Promise<void> {
    await this.page.context().clearCookies();
  }

  close(): Promise<void> {
    return this.browser.close();
  }
}
