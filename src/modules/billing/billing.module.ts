import { Module } from '@nestjs/common';
import { BillingController } from './controllers/billing.controller';
import { BillingService } from './services/billing.service';
import { PaystackService } from './services/paystack.service';
import { ContractsModule } from '../contracts/contracts.module';
import { PscCompanyModule } from '../psc-company/psc-company.module';

@Module({
  imports: [ContractsModule, PscCompanyModule],
  controllers: [BillingController],
  providers: [BillingService, PaystackService],
  exports: [BillingService, PaystackService],
})
export class BillingModule {}
