import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthRateLimitGuard } from '../../common/guards/auth-rate-limit.guard';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AuthController } from './controllers/auth.controller';
import { AuthService } from './services/auth.service';
import { IdentityClientService } from './services/identity-client.service';

@Global()
@Module({
  controllers: [AuthController],
  providers: [
    IdentityClientService,
    AuthService,
    AuthRateLimitGuard,
    RolesGuard,
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
  ],
  exports: [IdentityClientService, AuthService, AuthRateLimitGuard, RolesGuard],
})
export class AuthModule {}
