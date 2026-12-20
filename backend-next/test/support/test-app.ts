import { createHmac, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApp } from '../../src/app.setup';
import { hashPassword } from '../../src/core/auth/password-hasher';
import { AuthService } from '../../src/core/auth/auth.service';
import { MailTemplates } from '../../src/core/mail/mail-templates';
import { type Mail, MailService } from '../../src/core/mail/mail.service';
import { PrismaService } from '../../src/core/prisma/prisma.service';
import type {
  GlobalRole,
  Prisma,
  User,
} from '../../src/generated/prisma/client';
import { ORIGIN, testEnv } from './test-env';

export const PASSWORD = 'Correct-Horse-Battery-1';

type Agent = ReturnType<typeof request.agent>;

export interface RenderedMail extends Mail {
  html: string;
}

/**
 * Keeps messages instead of sending them. The only replaced component. The HTML
 * is the real one, and a variable missing from the context fails the test.
 */
class CapturingMailService {
  private readonly templates = new MailTemplates({ strict: true });
  readonly sent: RenderedMail[] = [];
  failNext = false;

  sendInBackground(mail: Mail): void {
    const { kind, subject, to, context } = mail;
    const html = this.templates.render(kind, subject, to, context);
    this.sent.push({ ...mail, html });
  }

  send(mail: Mail): Promise<boolean> {
    if (this.failNext) {
      this.failNext = false;
      return Promise.resolve(false);
    }
    this.sendInBackground(mail);
    return Promise.resolve(true);
  }
}

export const dataOf = <T = unknown>(body: unknown) =>
  (body as { data: T }).data;

export const codeOf = (body: unknown) =>
  (body as { error: { code: string } | null }).error?.code;

/**
 * RFC 6238 code for the secret of an otpauth:// URI. A code works once and
 * enrolment uses the current one: `ahead` gives the next, accepted already.
 */
export function totpFrom(uri: string, ahead = 0): string {
  const secret = new URL(uri).searchParams.get('secret') ?? '';
  const bits = [...secret.replace(/=+$/, '')]
    .map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c))
    .map((n) => n.toString(2).padStart(5, '0'))
    .join('');
  const key = Buffer.from(
    (bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)),
  );
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + ahead));
  const digest = createHmac('sha1', key).update(counter).digest();
  const offset = digest[digest.length - 1] & 0xf;
  const value = (digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return value.toString().padStart(6, '0');
}

export class TestApp {
  private readonly mailbox: CapturingMailService;
  readonly prisma: PrismaService;
  readonly auth: AuthService;

  private constructor(readonly nest: NestExpressApplication) {
    this.prisma = nest.get(PrismaService);
    this.auth = nest.get(AuthService);
    this.mailbox = nest.get<CapturingMailService>(MailService);
  }

  get mails(): RenderedMail[] {
    return this.mailbox.sent;
  }

  failNextMail(): void {
    this.mailbox.failNext = true;
  }

  /** For work that goes on after the response. */
  async eventually<T>(read: () => Promise<T | null>): Promise<T> {
    for (let attempt = 0; attempt < 50; attempt++) {
      const value = await read();
      if (value !== null) return value;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error('Nothing happened within 2.5 seconds');
  }

  /** Once per test file: the environment is read a single time. */
  static async start(overrides: Record<string, string> = {}): Promise<TestApp> {
    Object.assign(process.env, testEnv, overrides);
    // Imported late: ConfigModule reads the environment when it is loaded.
    const { AppModule } = jest.requireActual<
      typeof import('../../src/app.module')
    >('../../src/app.module');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailService)
      .useValue(new CapturingMailService())
      .compile();
    const nest = module.createNestApplication<NestExpressApplication>({
      bodyParser: false,
    });
    await configureApp(nest);
    // Listening for good: supertest would otherwise open and close the server
    // around each request, which breaks simultaneous ones.
    await nest.listen(0, '127.0.0.1');
    return new TestApp(nest);
  }

  stop(): Promise<void> {
    return this.nest.close();
  }

  /** A browser: keeps cookies and sends the frontend's Origin. */
  browser(): Agent {
    return request.agent(this.nest.getHttpServer()).set('Origin', ORIGIN);
  }

  async createUser(
    role: GlobalRole,
    data: Partial<Prisma.UserUncheckedCreateInput> = {},
  ): Promise<User> {
    const user = await this.prisma.unscoped.user.create({
      data: {
        name: `Test ${role}`,
        email: `${role.toLowerCase()}-${randomUUID()}@vunlera.test`,
        emailVerified: true,
        role,
        ...data,
      },
    });
    await this.prisma.unscoped.account.create({
      data: {
        userId: user.id,
        accountId: user.id,
        providerId: 'credential',
        password: await hashPassword(PASSWORD),
      },
    });
    return user;
  }

  signIn(browser: Agent, email: string, password = PASSWORD) {
    return browser.post('/api/v1/auth/sign-in/email').send({ email, password });
  }

  /** Signs in and enrols TOTP, as a first login has to. */
  async signInWithMfa(
    user: User,
  ): Promise<{ browser: Agent; totpURI: string }> {
    const browser = this.browser();
    await this.signIn(browser, user.email).expect(200);
    const enrolment = await browser
      .post('/api/v1/auth/two-factor/enable')
      .send({ password: PASSWORD })
      .expect(200);
    const { totpURI } = enrolment.body as { totpURI: string };
    await browser
      .post('/api/v1/auth/two-factor/verify-totp')
      .send({ code: totpFrom(totpURI) })
      .expect(200);
    return { browser, totpURI };
  }

  /** Signed in and past MFA, whatever the role. */
  async signedInBrowser(user: User): Promise<Agent> {
    if (user.role !== 'VIEWER') return (await this.signInWithMfa(user)).browser;
    const browser = this.browser();
    await this.signIn(browser, user.email).expect(200);
    return browser;
  }

  /** Makes the sessions of a user look as if they were opened earlier. */
  async ageSessions(userId: string, minutes: number): Promise<void> {
    const { internalAdapter } = await this.auth.auth.$context;
    const sessions = await this.prisma.unscoped.session.findMany({
      where: { userId },
    });
    for (const session of sessions) {
      // Clears Redis as well: the next request reads PostgreSQL.
      await internalAdapter.deleteSession(session.token);
      const createdAt = new Date(Date.now() - minutes * 60_000);
      await this.prisma.unscoped.session.create({
        data: { ...session, createdAt },
      });
    }
  }

  auditActions(userId: string): Promise<string[]> {
    return this.prisma.unscoped.auditLog
      .findMany({
        where: { OR: [{ actorId: userId }, { targetUserId: userId }] },
        orderBy: { createdAt: 'asc' },
      })
      .then((logs) => logs.map((log) => log.action));
  }
}
