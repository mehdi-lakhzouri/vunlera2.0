import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { FileStorage } from './file-storage';

/** For development: only the user that runs the API can read the files. */
export class FolderStorage extends FileStorage {
  private readonly root: string;

  constructor(root: string) {
    super();
    this.root = resolve(root);
  }

  protected async write(key: string, content: Buffer): Promise<void> {
    const path = this.pathOf(key);
    await mkdir(dirname(path), { recursive: true, mode: 0o700 });
    await writeFile(path, content, { mode: 0o600 });
  }

  protected erase(key: string): Promise<void> {
    return rm(this.pathOf(key), { force: true });
  }

  protected eraseFolder(folder: string): Promise<void> {
    return rm(this.pathOf(folder), { recursive: true, force: true });
  }

  /** A mistake in a key must not reach the rest of the disk. */
  private pathOf(key: string): string {
    const path = resolve(this.root, key);
    if (!path.startsWith(this.root + sep)) {
      throw new Error('This key is outside the folder of the uploads');
    }
    return path;
  }
}
