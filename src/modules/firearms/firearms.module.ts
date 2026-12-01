import { Module } from '@nestjs/common';
import { WorkforceModule } from '../workforce/workforce.module';
import { FirearmsController } from './controllers/firearms.controller';
import { FirearmsService } from './services/firearms.service';

@Module({
  imports: [WorkforceModule],
  controllers: [FirearmsController],
  providers: [FirearmsService],
  exports: [FirearmsService],
})
export class FirearmsModule {}
