import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Handlebars from 'handlebars';

const APP_NAME = 'Vunlera';
const LOGO_CID = 'logo@vunlera';
const DIRECTORY = join(__dirname, 'templates');

export type MailKind =
  | 'account-locked'
  | 'account-suspended'
  | 'email-change-notice'
  | 'email-change-verify'
  | 'email-verification'
  | 'invitation'
  | 'password-changed'
  | 'password-reset'
  | 'security-alert';

export type MailContext = Record<
  string,
  string | number | boolean | null | undefined
>;

export function formatMailDate(date: Date): string {
  const iso = date.toISOString();
  return `${iso.slice(0, 10)} - ${iso.slice(11, 16)} UTC`;
}

const BROWSERS: [RegExp, string][] = [
  [/Edg(e|A|iOS)?\//, 'Edge'],
  [/OPR\//, 'Opera'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];
const SYSTEMS: [RegExp, string][] = [
  [/Windows/, 'Windows'],
  [/Android/, 'Android'],
  [/iPhone|iPad/, 'iOS'],
  [/Mac OS X/, 'macOS'],
  [/Linux/, 'Linux'],
];

/**
 * "Chrome on Windows". The header itself is never quoted: whoever sends the
 * request writes it, and could put a message or a link in someone's mailbox.
 */
export function describeDevice(userAgent?: string | null): string {
  const find = (names: [RegExp, string][]) =>
    names.find(([pattern]) => pattern.test(userAgent ?? ''))?.[1];
  const known = [find(BROWSERS), find(SYSTEMS)].filter(Boolean);
  return known.join(' on ') || 'Unknown device';
}

/** Renders the HTML part of e-mails. Every value is escaped. */
export class MailTemplates {
  private readonly handlebars = Handlebars.create();
  private readonly templates = new Map<
    MailKind,
    Handlebars.TemplateDelegate<MailContext>
  >();
  readonly logo = {
    filename: 'vunlera-logo.png',
    content: readFileSync(join(DIRECTORY, 'vunlera-logo.png')),
    cid: LOGO_CID,
  };

  /** `strict` refuses a variable that the context does not have. For tests. */
  constructor(private readonly options: { strict?: boolean } = {}) {
    for (const name of ['header', 'button', 'footer']) {
      this.handlebars.registerPartial(
        name,
        readFileSync(join(DIRECTORY, 'partials', `${name}.hbs`), 'utf8'),
      );
    }
  }

  render(
    kind: MailKind,
    subject: string,
    to: string,
    context: MailContext,
  ): string {
    let template = this.templates.get(kind);
    if (!template) {
      template = this.handlebars.compile<MailContext>(
        readFileSync(join(DIRECTORY, `${kind}.hbs`), 'utf8'),
        this.options,
      );
      this.templates.set(kind, template);
    }
    return template({
      ...context,
      email: to,
      subject,
      logoCid: LOGO_CID,
      appName: APP_NAME,
      workspaceName: APP_NAME,
    });
  }
}
