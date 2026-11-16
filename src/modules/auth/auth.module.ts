import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthRateLimitGuard } from '../../common/guards/auth-rate-limit.guard';
import { EstateGrantGuard } from '../../common/guards/estate-grant.guard';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AuthController } from './controllers/auth.controller';
import { AuthService } from './services/auth.service';
import {
  ESTATE_ADMIN_RESOLVER,
  PrismaEstateAdminResolverService,
} from './services/estate-admin-resolver.service';
import { IdentityClientService } from './services/identity-client.service';

@Global()
@Module({
  controllers: [AuthController],
  providers: [
    IdentityClientService,
    AuthService,
    AuthRateLimitGuard,
    RolesGuard,
    EstateGrantGuard,
    {
      provide: ESTATE_ADMIN_RESOLVER,
      useClass: PrismaEstateAdminResolverService,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_GUARD,
      useClass: EstateGrantGuard,
    },
  ],
  exports: [
    IdentityClientService,
    AuthService,
    AuthRateLimitGuard,
    RolesGuard,
    EstateGrantGuard,
    ESTATE_ADMIN_RESOLVER,
  ],
})
export class AuthModule {}
