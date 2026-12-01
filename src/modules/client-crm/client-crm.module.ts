import { Module } from '@nestjs/common';
import { ContractsModule } from '../contracts/contracts.module';
import { ClientCommsController } from './controllers/client-comms.controller';
import { ClientEstatesController } from './controllers/client-estates.controller';
import { ClientRatingsController } from './controllers/client-ratings.controller';
import { ClientsController } from './controllers/clients.controller';
import { ClientCrmService } from './services/client-crm.service';

@Module({
  imports: [ContractsModule],
  controllers: [
    ClientsController,
    ClientEstatesController,
    ClientCommsController,
    ClientRatingsController,
  ],
  providers: [ClientCrmService],
  exports: [ClientCrmService],
})
export class ClientCrmModule {}
