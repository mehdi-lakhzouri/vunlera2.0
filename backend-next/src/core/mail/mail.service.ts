import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { AppConfig } from '../../config/app-config';
import {
  type MailContext,
  type MailKind,
  MailTemplates,
} from './mail-templates';

export interface Mail {
  /** Template name, for logs. Recipients and links are never logged. */
  kind: MailKind;
  to: string;
  subject: string;
  text: string;
  context: MailContext;
}

@Injectable()
export class MailService implements OnModuleDestroy {
  private readonly logger = new Logger(MailService.name);
  private readonly templates = new MailTemplates();
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(config: AppConfig) {
    const user = config.get('SMTP_USER', { infer: true });
    this.from = config.get('SMTP_FROM', { infer: true });
    this.transporter = createTransport({
      // A bulk invitation must not open one connection per message.
      pool: true,
      host: config.get('SMTP_HOST', { infer: true }),
      port: config.get('SMTP_PORT', { infer: true }),
      secure: config.get('SMTP_SECURE', { infer: true }),
      requireTLS: config.get('NODE_ENV', { infer: true }) === 'production',
      auth: user
        ? { user, pass: config.get('SMTP_PASSWORD', { infer: true }) }
        : undefined,
      connectionTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }

  /**
   * Sends without making the caller wait: response time must not reveal
   * whether an account exists. Failures are logged.
   */
  sendInBackground(mail: Mail): void {
    void this.send(mail);
  }

  /** Never rejects. False when the mail server did not take the message. */
  async send({ kind, context, ...mail }: Mail): Promise<boolean> {
    try {
      await this.transporter.sendMail({
        from: this.from,
        ...mail,
        html: this.templates.render(kind, mail.subject, mail.to, context),
        attachments: [this.templates.logo],
      });
      this.logger.log({ eventType: 'mail.sent', kind }, 'E-mail sent');
      return true;
    } catch (err) {
      this.logger.error(
        { err, eventType: 'mail.failed', kind },
        'E-mail could not be sent',
      );
      return false;
    }
  }

  onModuleDestroy(): void {
    this.transporter.close();
  }
}
