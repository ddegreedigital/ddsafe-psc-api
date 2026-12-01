import { Module } from '@nestjs/common';
import { InspectorFeedbackController } from './controllers/inspector-feedback.controller';
import { InspectorFeedbackService } from './services/inspector-feedback.service';

@Module({
  controllers: [InspectorFeedbackController],
  providers: [InspectorFeedbackService],
  exports: [InspectorFeedbackService],
})
export class InspectorFeedbackModule {}
