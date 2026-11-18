import { Module } from '@nestjs/common';
import { SitesController } from './controllers/sites.controller';
import { SitesService } from './services/sites.service';
import { ContractsModule } from '../contracts/contracts.module';

@Module({
  imports: [ContractsModule],
  controllers: [SitesController],
  providers: [SitesService],
  exports: [SitesService],
})
export class SitesModule {}
