import { createHmac, randomUUID } from 'node:crypto';

const LIFETIME_SECONDS = 30;

const encode = (value: object): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

/**
 * Proves to the Python service that a call comes from here. The contract is in
 * IA/README.md: HS256, short-lived, and used once, hence a new one per call.
 */
export function signServiceToken(
  secret: string,
  context: { actorId?: string; projectId?: string } = {},
): string {
  const iat = Math.floor(Date.now() / 1000);
  const unsigned = [
    encode({ alg: 'HS256', typ: 'JWT' }),
    encode({
      iss: 'vunlera-backend',
      aud: 'vunlera-ai',
      iat,
      exp: iat + LIFETIME_SECONDS,
      jti: randomUUID(),
      ...context,
    }),
  ].join('.');
  const signature = createHmac('sha256', secret)
    .update(unsigned)
    .digest('base64url');
  return `${unsigned}.${signature}`;
}
