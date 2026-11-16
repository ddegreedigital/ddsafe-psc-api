import { Module } from '@nestjs/common';
import { AdminController } from './controllers/admin.controller';
import { PscCompanyModule } from '../psc-company/psc-company.module';
import { SitesModule } from '../sites/sites.module';

@Module({
  imports: [PscCompanyModule, SitesModule],
  controllers: [AdminController],
})
export class AdminModule {}
