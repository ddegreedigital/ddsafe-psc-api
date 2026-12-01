import { Module } from '@nestjs/common';
import { RosterModule } from '../roster/roster.module';
import { WorkforceModule } from '../workforce/workforce.module';
import { LeavesController } from './controllers/leaves.controller';
import { OvertimeController } from './controllers/overtime.controller';
import { LeavesService } from './services/leaves.service';
import { OvertimeService } from './services/overtime.service';

@Module({
  imports: [WorkforceModule, RosterModule],
  controllers: [LeavesController, OvertimeController],
  providers: [LeavesService, OvertimeService],
  exports: [LeavesService, OvertimeService],
})
export class LeavesOvertimeModule {}
