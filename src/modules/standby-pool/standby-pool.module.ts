import { Module } from '@nestjs/common';
import { StandbyPoolController } from './controllers/standby-pool.controller';
import { StandbyPoolService } from './services/standby-pool.service';
import { WorkforceModule } from '../workforce/workforce.module';
import { RosterModule } from '../roster/roster.module';

@Module({
  imports: [WorkforceModule, RosterModule],
  controllers: [StandbyPoolController],
  providers: [StandbyPoolService],
  exports: [StandbyPoolService],
})
export class StandbyPoolModule {}
