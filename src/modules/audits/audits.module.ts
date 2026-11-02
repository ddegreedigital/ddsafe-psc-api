import { Module } from '@nestjs/common';
import { AuditsController } from './controllers/audits.controller';
import { AuditsService } from './services/audits.service';

@Module({
  controllers: [AuditsController],
  providers: [AuditsService],
  exports: [AuditsService],
})
export class AuditsModule {}
