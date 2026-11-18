import { Global, Module } from '@nestjs/common';
import {
  AccessAuditController,
  ProhibitedResourcesController,
} from './controllers/access-audit.controller';
import { AccessAuditService } from './services/access-audit.service';

@Global()
@Module({
  controllers: [AccessAuditController, ProhibitedResourcesController],
  providers: [AccessAuditService],
  exports: [AccessAuditService],
})
export class AccessAuditModule {}
