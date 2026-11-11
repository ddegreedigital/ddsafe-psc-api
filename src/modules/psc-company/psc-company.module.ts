import { Module } from '@nestjs/common';
import { PscCompanyController } from './controllers/psc-company.controller';
import { PscCompanyService } from './services/psc-company.service';
import { QoreIdService } from './services/qoreid.service';

@Module({
  controllers: [PscCompanyController],
  providers: [PscCompanyService, QoreIdService],
  exports: [PscCompanyService, QoreIdService],
})
export class PscCompanyModule {}
