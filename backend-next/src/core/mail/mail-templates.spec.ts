import { createTransport } from 'nodemailer';
import {
  describeDevice,
  formatMailDate,
  type MailContext,
  MailTemplates,
} from './mail-templates';

const ALERT: MailContext = {
  preheader: 'Preview',
  title: 'Passkey added',
  message: 'A new passkey can sign in.',
  byAdmin: false,
  whenLabel: '2026-12-20 - 10:00 UTC',
  ipAddressLabel: '203.0.113.9',
  deviceLabel: 'Chrome on Windows',
  forgotPasswordUrl: 'https://app.test/forgot-password',
  eventRef: 'evt_test',
};

describe('E-mail templates', () => {
  const templates = new MailTemplates({ strict: true });
  const render = (context: MailContext) =>
    templates.render('security-alert', 'Subject', 'a@vunlera.test', context);

  it('escapes every value', () => {
    const html = render({ ...ALERT, message: '<img src=x onerror="x()">' });
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img src&#x3D;x');
  });

  it('hides the origin of what an administrator did', () => {
    expect(render(ALERT)).toContain('203.0.113.9');
    expect(render({ ...ALERT, byAdmin: true })).not.toContain('203.0.113.9');
  });

  it('refuses a missing variable when strict', () => {
    expect(() => render({ ...ALERT, title: undefined })).not.toThrow();
    const incomplete = { ...ALERT };
    delete incomplete.title;
    expect(() => render(incomplete)).toThrow(/title/);
  });

  it('embeds the logo instead of loading it from a server', async () => {
    const html = render(ALERT);
    expect(html).not.toMatch(/<img[^>]+src="https?:/);
    const { message } = await createTransport({
      streamTransport: true,
      buffer: true,
    }).sendMail({
      from: 'a@b.test',
      to: 'c@d.test',
      html,
      attachments: [templates.logo],
    });
    const source = (message as Buffer).toString();
    expect(html).toContain(`cid:${templates.logo.cid}`);
    expect(source).toContain(`Content-ID: <${templates.logo.cid}>`);
  });

  it.each([
    [
      'Mozilla/5.0 (Windows NT 10.0) Chrome/143.0 Safari/537.36 Edg/143.0',
      'Edge on Windows',
    ],
    [
      'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Firefox/140.0',
      'Firefox on Linux',
    ],
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) Safari/604.1',
      'Safari on iOS',
    ],
    ['Visit https://evil.test now', 'Unknown device'],
    [null, 'Unknown device'],
  ])('describes %s', (userAgent, expected) => {
    expect(describeDevice(userAgent)).toBe(expected);
  });

  it('writes dates in UTC', () => {
    expect(formatMailDate(new Date('2026-12-20T09:05:59Z'))).toBe(
      '2026-12-20 - 09:05 UTC',
    );
  });
});
