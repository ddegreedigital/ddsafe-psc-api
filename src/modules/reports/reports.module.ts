import { Module } from '@nestjs/common';
import { ReportsController } from './controllers/reports.controller';
import { ReportsService } from './services/reports.service';
import { ContractsModule } from '../contracts/contracts.module';
import { RosterModule } from '../roster/roster.module';
import { IncidentsModule } from '../incidents/incidents.module';
import { AuditsModule } from '../audits/audits.module';

@Module({
  imports: [ContractsModule, RosterModule, IncidentsModule, AuditsModule],
  controllers: [ReportsController],
  providers: [ReportsService],
  exports: [ReportsService],
})
export class ReportsModule {}
