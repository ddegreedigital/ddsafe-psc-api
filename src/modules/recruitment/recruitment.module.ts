import { Module } from '@nestjs/common';
import { WorkforceModule } from '../workforce/workforce.module';
import { CandidatesController } from './controllers/candidates.controller';
import { CandidatesService } from './services/candidates.service';

@Module({
  imports: [WorkforceModule],
  controllers: [CandidatesController],
  providers: [CandidatesService],
  exports: [CandidatesService],
})
export class RecruitmentModule {}
