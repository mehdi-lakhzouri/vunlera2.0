import * as argon2 from 'argon2';
import { hashPassword, verifyPassword } from './password-hasher';

describe('password hasher', () => {
  it('uses Argon2id with the legacy parameters', async () => {
    expect(await hashPassword('secret')).toMatch(
      /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/,
    );
  });

  it('accepts a hash produced by the legacy backend', async () => {
    const hash = await argon2.hash('Legacy-Password-1', {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });
    expect(await verifyPassword({ hash, password: 'Legacy-Password-1' })).toBe(
      true,
    );
    expect(await verifyPassword({ hash, password: 'other' })).toBe(false);
  });

  it('refuses a value that is not an Argon2 hash', async () => {
    expect(await verifyPassword({ hash: 'plain', password: 'plain' })).toBe(
      false,
    );
  });
});
