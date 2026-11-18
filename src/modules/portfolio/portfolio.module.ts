import { Module } from '@nestjs/common';
import { PortfolioController } from './controllers/portfolio.controller';
import { PortfolioService } from './services/portfolio.service';
import { ContractsModule } from '../contracts/contracts.module';
import { RosterModule } from '../roster/roster.module';
import { IncidentsModule } from '../incidents/incidents.module';
import { AuditsModule } from '../audits/audits.module';

@Module({
  imports: [ContractsModule, RosterModule, IncidentsModule, AuditsModule],
  controllers: [PortfolioController],
  providers: [PortfolioService],
  exports: [PortfolioService],
})
export class PortfolioModule {}
