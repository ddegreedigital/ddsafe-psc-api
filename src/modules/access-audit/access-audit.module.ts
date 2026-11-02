import { Global, Module } from '@nestjs/common';
import { AccessAuditController } from './controllers/access-audit.controller';
import { AccessAuditService } from './services/access-audit.service';

@Global()
@Module({
  controllers: [AccessAuditController],
  providers: [AccessAuditService],
  exports: [AccessAuditService],
})
export class AccessAuditModule {}
