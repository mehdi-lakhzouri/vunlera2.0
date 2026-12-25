import { HttpStatus, Logger } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';

/**
 * Where the files of the users are kept: a folder of this machine, or a bucket. A key
 * looks like a path, `scan-reports/…/report.json`. It is new for each file, and never
 * comes from a request.
 */
export abstract class FileStorage {
  private readonly logger = new Logger(FileStorage.name);

  save(key: string, content: Buffer, contentType: string): Promise<void> {
    return this.attempt('save', () => this.write(key, content, contentType));
  }

  /** What is already gone is fine. */
  remove(key: string): Promise<void> {
    return this.attempt('remove', () => this.erase(key));
  }

  /** Everything below it. */
  removeFolder(folder: string): Promise<void> {
    return this.attempt('remove-folder', () => this.eraseFolder(folder));
  }

  protected abstract write(
    key: string,
    content: Buffer,
    contentType: string,
  ): Promise<void>;
  protected abstract erase(key: string): Promise<void>;
  protected abstract eraseFolder(folder: string): Promise<void>;

  private async attempt(
    operation: string,
    work: () => Promise<void>,
  ): Promise<void> {
    try {
      await work();
    } catch (err) {
      const { name, message } = err as Error;
      this.logger.error(
        { eventType: 'storage.failed', operation, reason: name, message },
        'The file storage refused an operation or did not answer',
      );
      throw new AppError(
        ErrorCode.SERVICE_UNAVAILABLE,
        'The file storage is not available. Try again later.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
  }
}
