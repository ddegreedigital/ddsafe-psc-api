import { Global, Module } from '@nestjs/common';
import { GRANTS_PORT } from './interfaces/grants-port.interface';
import { LocalGrantsService } from './services/local-grants.service';
import { GrantsController } from './controllers/grants.controller';

@Global()
@Module({
  controllers: [GrantsController],
  providers: [
    {
      provide: GRANTS_PORT,
      useClass: LocalGrantsService,
    },
  ],
  exports: [GRANTS_PORT],
})
export class GrantsModule {}
