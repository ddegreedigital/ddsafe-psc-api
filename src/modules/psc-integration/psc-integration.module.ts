import { Global, Module } from '@nestjs/common';
import { EstateApiClientService } from './services/estate-api-client.service';
import { EstateSyncService } from './services/estate-sync.service';

@Global()
@Module({
  providers: [EstateApiClientService, EstateSyncService],
  exports: [EstateApiClientService, EstateSyncService],
})
export class PscIntegrationModule {}
