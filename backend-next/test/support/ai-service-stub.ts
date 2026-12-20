import { createHmac } from 'node:crypto';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export const SERVICE_SECRET = 'test-only-service-secret-with-32-characters';

export interface ReceivedCall {
  method: string;
  path: string;
  correlationId: string | undefined;
  claims: Record<string, unknown>;
  body: unknown;
}

type Reply = { status: number; data?: unknown; error?: object; raw?: string };

/** Stands for the Python service. Checks the signature as it does. */
export class AiServiceStub {
  readonly calls: ReceivedCall[] = [];
  reply: (call: ReceivedCall) => Reply | Promise<Reply> = () => ({
    status: 200,
    data: { status: 'ok' },
  });

  private constructor(private readonly server: Server) {}

  static async start(): Promise<AiServiceStub> {
    const server = createServer();
    const stub = new AiServiceStub(server);
    server.on('request', (req, res) => {
      void stub.answer(req).then(({ status, data, error, raw }) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(
          raw ??
            JSON.stringify({
              data: data ?? null,
              meta: {},
              error: error ?? null,
            }),
        );
      });
    });
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    return stub;
  }

  get url(): string {
    const { port } = this.server.address() as AddressInfo;
    return `http://127.0.0.1:${port}`;
  }

  stop(): Promise<void> {
    this.server.closeAllConnections();
    return new Promise((resolve) => this.server.close(() => resolve()));
  }

  private async answer(req: IncomingMessage): Promise<Reply> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const text = Buffer.concat(chunks).toString();

    const token = (req.headers.authorization ?? '').replace('Bearer ', '');
    const [header, payload, signature] = token.split('.');
    const expected = createHmac('sha256', SERVICE_SECRET)
      .update(`${header}.${payload}`)
      .digest('base64url');
    if (signature !== expected) {
      return { status: 401, error: { code: 'UNAUTHORIZED', message: 'No.' } };
    }
    const call: ReceivedCall = {
      method: req.method ?? '',
      path: req.url ?? '',
      correlationId: req.headers['x-correlation-id'] as string | undefined,
      claims: JSON.parse(
        Buffer.from(payload, 'base64url').toString(),
      ) as Record<string, unknown>,
      body: text ? (JSON.parse(text) as unknown) : undefined,
    };
    this.calls.push(call);
    return this.reply(call);
  }
}
