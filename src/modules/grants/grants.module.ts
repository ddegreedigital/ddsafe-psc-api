import { Global, Module } from '@nestjs/common';
import { GRANTS_PORT } from './interfaces/grants-port.interface';
import { PrismaGrantsService } from './services/prisma-grants.service';
import { GrantsController } from './controllers/grants.controller';

@Global()
@Module({
  controllers: [GrantsController],
  providers: [
    {
      provide: GRANTS_PORT,
      useClass: PrismaGrantsService,
    },
  ],
  exports: [GRANTS_PORT],
})
export class GrantsModule {}
