import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { ContractsModule } from '../contracts/contracts.module';
import { IncidentsModule } from '../incidents/incidents.module';
import { RosterModule } from '../roster/roster.module';
import { WorkforceModule } from '../workforce/workforce.module';
import { ClientPortalController } from './controllers/client-portal.controller';
import { ClientPortalService } from './services/client-portal.service';

@Module({
  imports: [
    RosterModule,
    WorkforceModule,
    IncidentsModule,
    BillingModule,
    ContractsModule,
  ],
  controllers: [ClientPortalController],
  providers: [ClientPortalService],
  exports: [ClientPortalService],
})
export class ClientPortalModule {}
