import { mkdir, mkdtemp, readdir, readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import { BucketStorage } from './bucket.storage';
import { FolderStorage } from './folder.storage';

const JSON_TYPE = 'application/json';
const file = Buffer.from('{"site":[]}');
const unavailable = { code: 'SERVICE_UNAVAILABLE', status: 503 };

let logged: jest.SpyInstance;
beforeEach(() => {
  logged = jest.spyOn(Logger.prototype, 'error').mockImplementation();
});
afterEach(() => logged.mockRestore());

describe('FolderStorage', () => {
  /** Made for one test, and the most that a mistake could reach. */
  let around: string;
  let root: string;
  let files: FolderStorage;
  beforeEach(async () => {
    around = await mkdtemp(join(tmpdir(), 'vunlera-storage-'));
    root = join(around, 'uploads');
    await mkdir(join(around, 'other'));
    files = new FolderStorage(root);
  });

  it('writes, then removes one file or a whole folder', async () => {
    await files.save('reports/a/1.json', file, JSON_TYPE);
    await files.save('reports/a/2.json', file, JSON_TYPE);
    await files.save('reports/ab/3.json', file, JSON_TYPE);
    expect(await readFile(join(root, 'reports/a/1.json'))).toEqual(file);
    await files.remove('reports/a/1.json');
    expect(await readdir(join(root, 'reports/a'))).toEqual(['2.json']);
    await files.removeFolder('reports/a/');
    expect(await readdir(join(root, 'reports'))).toEqual(['ab']);
  });

  it('does not mind what is already gone', async () => {
    await files.remove('reports/none.json');
    await files.removeFolder('reports/');
    expect(logged).not.toHaveBeenCalled();
  });

  it.each(['../other', '../uploads-of-somebody', ''])(
    'never leaves its folder: %p',
    async (key) => {
      await files.save('reports/1.json', file, JSON_TYPE);
      const kept = [
        files.save(key, file, JSON_TYPE),
        files.remove(key),
        files.removeFolder(key),
      ];
      for (const refused of kept) {
        await expect(refused).rejects.toMatchObject(unavailable);
      }
      expect(await readdir(around)).toEqual(['other', 'uploads']);
      expect(await readdir(join(root, 'reports'))).toEqual(['1.json']);
    },
  );
});

/** The protocol only. A real bucket is not needed to run the tests. */
describe('BucketStorage', () => {
  const received: { call: string; body: string; headers: string }[] = [];
  let answer: (call: string) => { status?: number; body?: string };
  let server: Server;
  let files: BucketStorage;

  beforeAll(async () => {
    server = createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => chunks.push(chunk));
      request.on('end', () => {
        const call = `${request.method} ${request.url}`;
        received.push({
          call,
          body: Buffer.concat(chunks).toString(),
          headers: JSON.stringify(request.headers),
        });
        const { status = 200, body = '' } = answer(call);
        response.writeHead(status, { 'content-type': 'application/xml' });
        response.end(body);
      });
    });
    await new Promise<void>((ready) =>
      server.listen(0, '127.0.0.1', () => ready()),
    );
    const { port } = server.address() as AddressInfo;
    files = new BucketStorage({
      bucket: 'files',
      region: 'eu-west-3',
      endpoint: `http://127.0.0.1:${port}`,
      credentials: { accessKeyId: 'key-id', secretAccessKey: 'key-secret' },
    });
  });
  beforeEach(() => {
    received.length = 0;
    answer = () => ({});
  });
  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });

  const listOf = (keys: string[], next?: string) => `
    <ListBucketResult>
      <IsTruncated>${Boolean(next)}</IsTruncated>
      ${next ? `<NextContinuationToken>${next}</NextContinuationToken>` : ''}
      ${keys.map((key) => `<Contents><Key>${key}</Key></Contents>`).join('')}
    </ListBucketResult>`;

  it('sends the file, signed, and never the secret', async () => {
    await files.save('reports/1.json', file, JSON_TYPE);
    const [{ call, body, headers }] = received;
    expect(call).toMatch(/^PUT \/files\/reports\/1\.json/);
    expect(body).toContain('{"site":[]}');
    expect(headers).toContain(JSON_TYPE);
    expect(headers).toContain('AWS4-HMAC-SHA256');
    expect(headers).not.toContain('key-secret');
  });

  it('removes a folder page after page', async () => {
    answer = (call) => {
      if (!call.startsWith('GET')) return { body: '<DeleteResult/>' };
      return call.includes('continuation-token')
        ? { body: listOf(['reports/a/3.json']) }
        : { body: listOf(['reports/a/1.json', 'reports/a/2.json'], 'more') };
    };
    await files.removeFolder('reports/a/');
    expect(received.map(({ call }) => call.split(' ')[0])).toEqual([
      'GET',
      'POST',
      'GET',
      'POST',
    ]);
    expect(received[0].call).toContain('prefix=reports%2Fa%2F');
    expect(received[1].body).toContain('<Key>reports/a/2.json</Key>');
    expect(received[3].body).toContain('<Key>reports/a/3.json</Key>');
  });

  it('asks to delete nothing in an empty folder', async () => {
    answer = () => ({ body: listOf([]) });
    await files.removeFolder('reports/none/');
    expect(received).toHaveLength(1);
  });

  it('fails when a file stays', async () => {
    answer = (call) => ({
      body: call.startsWith('GET')
        ? listOf(['reports/a/1.json'])
        : '<DeleteResult><Error><Key>reports/a/1.json</Key><Code>AccessDenied</Code></Error></DeleteResult>',
    });
    await expect(files.removeFolder('reports/a/')).rejects.toMatchObject(
      unavailable,
    );
  });

  it('tells the user nothing about the bucket', async () => {
    answer = () => ({
      status: 403,
      body: '<Error><Code>AccessDenied</Code><Message>No access to files</Message></Error>',
    });
    const refused = await files.remove('reports/1.json').catch((e: Error) => e);
    expect(refused).toMatchObject({
      ...unavailable,
      message: 'The file storage is not available. Try again later.',
    });
    expect(JSON.stringify(logged.mock.calls)).toContain('AccessDenied');
    expect(JSON.stringify(logged.mock.calls)).not.toContain('key-secret');
  });
});
