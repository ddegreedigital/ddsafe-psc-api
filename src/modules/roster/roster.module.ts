import { Module } from '@nestjs/common';
import { RosterController } from './controllers/roster.controller';
import { RosterService } from './services/roster.service';
import { WorkforceModule } from '../workforce/workforce.module';
import { SitesModule } from '../sites/sites.module';

@Module({
  imports: [WorkforceModule, SitesModule],
  controllers: [RosterController],
  providers: [RosterService],
  exports: [RosterService],
})
export class RosterModule {}
