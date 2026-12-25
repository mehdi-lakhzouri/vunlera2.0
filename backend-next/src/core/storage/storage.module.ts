import { Global, Module } from '@nestjs/common';
import { AppConfig } from '../../config/app-config';
import { BucketStorage } from './bucket.storage';
import { FileStorage } from './file-storage';
import { FolderStorage } from './folder.storage';

@Global()
@Module({
  providers: [
    {
      provide: FileStorage,
      inject: [AppConfig],
      useFactory: (config: AppConfig): FileStorage => {
        const bucket = config.get('S3_BUCKET', { infer: true });
        if (!bucket) {
          return new FolderStorage(config.get('UPLOADS_DIR', { infer: true }));
        }
        const accessKeyId = config.get('S3_ACCESS_KEY_ID', { infer: true });
        const secretAccessKey = config.get('S3_SECRET_ACCESS_KEY', {
          infer: true,
        });
        return new BucketStorage({
          bucket,
          region: config.get('S3_REGION', { infer: true }),
          endpoint: config.get('S3_ENDPOINT', { infer: true }),
          credentials:
            accessKeyId && secretAccessKey
              ? { accessKeyId, secretAccessKey }
              : undefined,
        });
      },
    },
  ],
  exports: [FileStorage],
})
export class StorageModule {}
