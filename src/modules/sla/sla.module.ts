import { Module } from '@nestjs/common';
import { AuditsModule } from '../audits/audits.module';
import { ContractsModule } from '../contracts/contracts.module';
import { SlaBreachesController } from './controllers/sla-breaches.controller';
import { SlaController } from './controllers/sla.controller';
import { SlaService } from './services/sla.service';

@Module({
  imports: [ContractsModule, AuditsModule],
  controllers: [SlaController, SlaBreachesController],
  providers: [SlaService],
  exports: [SlaService],
})
export class SlaModule {}
