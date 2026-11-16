import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GRANTS_PORT } from './interfaces/grants-port.interface';
import { PrismaGrantsService } from './services/prisma-grants.service';
import { EstateApiGrantsAdapter } from './services/estate-api-grants.service';
import { GrantsController } from './controllers/grants.controller';

@Global()
@Module({
  controllers: [GrantsController],
  providers: [
    PrismaGrantsService,
    EstateApiGrantsAdapter,
    {
      provide: GRANTS_PORT,
      useFactory: (
        configService: ConfigService,
        prismaGrants: PrismaGrantsService,
        estateApiGrants: EstateApiGrantsAdapter,
      ) =>
        configService.get<string>('GRANTS_PROVIDER') === 'estate-api'
          ? estateApiGrants
          : prismaGrants,
      inject: [ConfigService, PrismaGrantsService, EstateApiGrantsAdapter],
    },
  ],
  exports: [GRANTS_PORT, PrismaGrantsService, EstateApiGrantsAdapter],
})
export class GrantsModule {}
