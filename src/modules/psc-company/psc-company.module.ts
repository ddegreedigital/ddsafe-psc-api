import { Module } from '@nestjs/common';
import { PscCompanyController } from './controllers/psc-company.controller';
import { PscCompanyService } from './services/psc-company.service';

@Module({
  controllers: [PscCompanyController],
  providers: [PscCompanyService],
  exports: [PscCompanyService],
})
export class PscCompanyModule {}
