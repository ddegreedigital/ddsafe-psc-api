import { Module } from '@nestjs/common';
import { IncidentsModule } from '../incidents/incidents.module';
import { SitesModule } from '../sites/sites.module';
import { WorkforceModule } from '../workforce/workforce.module';
import { PscSosController } from './controllers/psc-sos.controller';
import { PscSosService } from './services/psc-sos.service';

@Module({
  imports: [SitesModule, WorkforceModule, IncidentsModule],
  controllers: [PscSosController],
  providers: [PscSosService],
  exports: [PscSosService],
})
export class PscSosModule {}
