import { createHash } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { AppConfig } from '../../config/app-config';
import { BreachedPasswordService } from './breached-password.service';

const PASSWORD = 'correct horse battery staple';
const SHA1 = createHash('sha1').update(PASSWORD).digest('hex').toUpperCase();

describe('BreachedPasswordService', () => {
  const service = (enabled = true) =>
    new BreachedPasswordService({ get: () => enabled } as unknown as AppConfig);
  let fetchMock: jest.SpyInstance;
  let warn: jest.SpyInstance;

  beforeEach(() => {
    fetchMock = jest.spyOn(globalThis, 'fetch');
    warn = jest.spyOn(Logger.prototype, 'warn').mockReturnValue(undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  const answer = (body: string, status = 200) =>
    fetchMock.mockResolvedValue(new Response(body, { status }));

  it('recognises a breached password from its hash prefix alone', async () => {
    answer(`${SHA1.slice(5)}:42\r\n${'0'.repeat(35)}:1`);
    expect(await service().isBreached(PASSWORD)).toBe(true);
    const [url] = fetchMock.mock.calls[0] as [URL | string];
    expect(String(url)).toBe(
      `https://api.pwnedpasswords.com/range/${SHA1.slice(0, 5)}`,
    );
  });

  it('accepts an unknown one, padding entries included', async () => {
    answer(`${'0'.repeat(35)}:7\r\n${SHA1.slice(5)}:0`);
    expect(await service().isBreached(PASSWORD)).toBe(false);
  });

  it('lets the password through, and says so, during an outage', async () => {
    answer('', 503);
    expect(await service().isBreached(PASSWORD)).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(PASSWORD);
  });

  it('does not wait for ever', async () => {
    jest.useFakeTimers();
    fetchMock.mockReturnValue(new Promise(() => undefined));
    const result = service().isBreached(PASSWORD);
    await jest.advanceTimersByTimeAsync(3_000);
    expect(await result).toBe(false);
    jest.useRealTimers();
  });

  it('calls nobody when it is off', async () => {
    expect(await service(false).isBreached(PASSWORD)).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
