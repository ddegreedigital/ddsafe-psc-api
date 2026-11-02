import { Module } from '@nestjs/common';
import { AdminController } from './controllers/admin.controller';
import { PscCompanyModule } from '../psc-company/psc-company.module';

@Module({
  imports: [PscCompanyModule],
  controllers: [AdminController],
})
export class AdminModule {}
