import { Module } from '@nestjs/common';
import { WorkforceController } from './controllers/workforce.controller';
import { WorkforceTrainingsController } from './controllers/workforce-trainings.controller';
import { WorkforceService } from './services/workforce.service';

@Module({
  controllers: [WorkforceController, WorkforceTrainingsController],
  providers: [WorkforceService],
  exports: [WorkforceService],
})
export class WorkforceModule {}
