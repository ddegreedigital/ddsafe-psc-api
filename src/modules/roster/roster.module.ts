import { Module } from '@nestjs/common';
import { RosterController } from './controllers/roster.controller';
import { RosterService } from './services/roster.service';
import { WorkforceModule } from '../workforce/workforce.module';

@Module({
  imports: [WorkforceModule],
  controllers: [RosterController],
  providers: [RosterService],
  exports: [RosterService],
})
export class RosterModule {}
