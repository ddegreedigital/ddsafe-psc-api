import { Module } from '@nestjs/common';
import { WorkforceController } from './controllers/workforce.controller';
import { WorkforceService } from './services/workforce.service';

@Module({
  controllers: [WorkforceController],
  providers: [WorkforceService],
  exports: [WorkforceService],
})
export class WorkforceModule {}
