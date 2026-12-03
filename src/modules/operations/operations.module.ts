import { Module } from '@nestjs/common';
import { OperationsController } from './controllers/operations.controller';
import { PatrolsController } from './controllers/patrols.controller';
import { OperationsService } from './services/operations.service';
import { PatrolsService } from './services/patrols.service';
import { RosterModule } from '../roster/roster.module';
import { IncidentsModule } from '../incidents/incidents.module';
import { AuditsModule } from '../audits/audits.module';

@Module({
  imports: [RosterModule, IncidentsModule, AuditsModule],
  controllers: [OperationsController, PatrolsController],
  providers: [OperationsService, PatrolsService],
  exports: [OperationsService, PatrolsService],
})
export class OperationsModule {}
