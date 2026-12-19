import * as argon2 from 'argon2';

/**
 * Argon2id with the legacy parameters. Hashes are standard PHC strings, so
 * legacy password hashes can be copied into accounts.password unchanged.
 */
const OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456, // 19 MiB
  timeCost: 2,
  parallelism: 1,
} as const;

export const hashPassword = (password: string): Promise<string> =>
  argon2.hash(password, OPTIONS);

export const verifyPassword = async ({
  hash,
  password,
}: {
  hash: string;
  password: string;
}): Promise<boolean> => {
  // argon2.verify throws on anything that is not an Argon2 hash.
  if (!hash.startsWith('$argon2')) return false;
  return argon2.verify(hash, password);
};
