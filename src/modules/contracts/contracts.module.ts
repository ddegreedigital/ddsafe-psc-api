import { Module } from '@nestjs/common';
import { ContractsController } from './controllers/contracts.controller';
import { ContractsService } from './services/contracts.service';
import { ServiceCatalogModule } from '../service-catalog/service-catalog.module';
import { IncidentsModule } from '../incidents/incidents.module';
import { AuditsModule } from '../audits/audits.module';

@Module({
  imports: [ServiceCatalogModule, IncidentsModule, AuditsModule],
  controllers: [ContractsController],
  providers: [ContractsService],
  exports: [ContractsService],
})
export class ContractsModule {}
