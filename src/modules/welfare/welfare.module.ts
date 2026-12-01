import { Module } from '@nestjs/common';
import { WorkforceModule } from '../workforce/workforce.module';
import { WelfareController } from './controllers/welfare.controller';
import { WelfareService } from './services/welfare.service';

@Module({
  imports: [WorkforceModule],
  controllers: [WelfareController],
  providers: [WelfareService],
  exports: [WelfareService],
})
export class WelfareModule {}
