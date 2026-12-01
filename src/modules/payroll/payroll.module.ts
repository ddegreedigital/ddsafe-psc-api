import { Module } from '@nestjs/common';
import { LeavesOvertimeModule } from '../leaves-overtime/leaves-overtime.module';
import { WorkforceModule } from '../workforce/workforce.module';
import { PayrollController } from './controllers/payroll.controller';
import { PayrollService } from './services/payroll.service';

@Module({
  imports: [WorkforceModule, LeavesOvertimeModule],
  controllers: [PayrollController],
  providers: [PayrollService],
  exports: [PayrollService],
})
export class PayrollModule {}
