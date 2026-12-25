import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  paginateListObjectsV2,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { FileStorage } from './file-storage';

/** Shorter than the transaction of the deletion that waits for it. */
const ERASE_TIMEOUT_MS = 3_000;

export interface BucketOptions {
  bucket: string;
  region: string;
  /** For what is compatible with S3 without being AWS: MinIO, R2, Scaleway… */
  endpoint?: string;
  /** Without them, the role of the machine is used. */
  credentials?: { accessKeyId: string; secretAccessKey: string };
}

/** For production. The bucket is private: nothing here gives a public address. */
export class BucketStorage extends FileStorage {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor({ bucket, region, endpoint, credentials }: BucketOptions) {
    super();
    this.bucket = bucket;
    this.client = new S3Client({
      region,
      endpoint,
      credentials,
      // Most of the others have no address of its own for each bucket.
      forcePathStyle: Boolean(endpoint),
      maxAttempts: 2,
      requestHandler: { connectionTimeout: 2_000, requestTimeout: 8_000 },
    });
  }

  protected async write(
    key: string,
    content: Buffer,
    contentType: string,
  ): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: content,
        ContentType: contentType,
      }),
    );
  }

  protected async erase(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
    );
  }

  protected async eraseFolder(folder: string): Promise<void> {
    const options = { abortSignal: AbortSignal.timeout(ERASE_TIMEOUT_MS) };
    const pages = paginateListObjectsV2(
      { client: this.client },
      { Bucket: this.bucket, Prefix: folder },
      options,
    );
    for await (const { Contents = [] } of pages) {
      if (Contents.length === 0) continue;
      const { Errors = [] } = await this.client.send(
        new DeleteObjectsCommand({
          Bucket: this.bucket,
          Delete: {
            Objects: Contents.map(({ Key }) => ({ Key })),
            Quiet: true,
          },
        }),
        options,
      );
      // The request succeeds even when some of the files stay.
      if (Errors.length > 0) {
        throw new Error(`${Errors.length} files stay: ${Errors[0].Code}`);
      }
    }
  }
}
