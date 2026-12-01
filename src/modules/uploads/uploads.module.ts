import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LocalStorageAdapter } from './adapters/local-storage.adapter';
import { R2StorageAdapter } from './adapters/r2-storage.adapter';
import { UploadsController } from './controllers/uploads.controller';
import { STORAGE_PROVIDER_PORT } from './ports/storage-provider.port';
import { UploadsService } from './services/uploads.service';

@Module({
  controllers: [UploadsController],
  providers: [
    R2StorageAdapter,
    LocalStorageAdapter,
    {
      provide: STORAGE_PROVIDER_PORT,
      useFactory: (
        configService: ConfigService,
        r2Adapter: R2StorageAdapter,
        localAdapter: LocalStorageAdapter,
      ) => {
        const hasR2OrS3 =
          Boolean(
            configService.get<string>('R2_BUCKET_NAME') ||
              configService.get<string>('STORAGE_S3_BUCKET'),
          ) && r2Adapter.isConfigured;
        return hasR2OrS3 ? r2Adapter : localAdapter;
      },
      inject: [ConfigService, R2StorageAdapter, LocalStorageAdapter],
    },
    UploadsService,
  ],
  exports: [UploadsService, STORAGE_PROVIDER_PORT],
})
export class UploadsModule {}
