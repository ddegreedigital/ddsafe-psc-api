import { Module } from '@nestjs/common';
import { OperationsController } from './controllers/operations.controller';
import { OperationsService } from './services/operations.service';
import { RosterModule } from '../roster/roster.module';
import { IncidentsModule } from '../incidents/incidents.module';
import { AuditsModule } from '../audits/audits.module';

@Module({
  imports: [RosterModule, IncidentsModule, AuditsModule],
  controllers: [OperationsController],
  providers: [OperationsService],
  exports: [OperationsService],
})
export class OperationsModule {}
