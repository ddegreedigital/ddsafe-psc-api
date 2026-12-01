import { Module } from '@nestjs/common';
import { NdpaAccessLogController } from './controllers/ndpa-access-log.controller';
import { NdpaController } from './controllers/ndpa.controller';
import { NdpaService } from './services/ndpa.service';

@Module({
  controllers: [NdpaController, NdpaAccessLogController],
  providers: [NdpaService],
  exports: [NdpaService],
})
export class NdpaModule {}
