import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { AppConfig } from '../../config/app-config';

export interface Mail {
  /** Template name, for logs. Recipients and links are never logged. */
  kind: string;
  to: string;
  subject: string;
  text: string;
}

@Injectable()
export class MailService implements OnModuleDestroy {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(config: AppConfig) {
    const user = config.get('SMTP_USER', { infer: true });
    this.from = config.get('SMTP_FROM', { infer: true });
    this.transporter = createTransport({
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
  sendInBackground({ kind, ...mail }: Mail): void {
    this.transporter.sendMail({ from: this.from, ...mail }).then(
      () => this.logger.log({ eventType: 'mail.sent', kind }, 'E-mail sent'),
      (err: unknown) =>
        this.logger.error(
          { err, eventType: 'mail.failed', kind },
          'E-mail could not be sent',
        ),
    );
  }

  onModuleDestroy(): void {
    this.transporter.close();
  }
}
