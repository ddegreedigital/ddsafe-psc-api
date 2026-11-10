import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import {
  IS_PUBLIC_KEY,
  REQUIRE_AUTH_KEY,
} from '../decorators/public.decorator';
import { CurrentUserPayload } from '../decorators/current-user.decorator';
import { UserRole } from '../enums/role.enum';
import { AuthService } from '../../modules/auth/services/auth.service';
import { IdentityClientService } from '../../modules/auth/services/identity-client.service';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  private readonly strictMode: boolean;

  constructor(
    private readonly reflector: Reflector,
    private readonly configService: ConfigService,
    private readonly identityClient: IdentityClientService,
    private readonly authService: AuthService,
  ) {
    this.strictMode =
      this.configService.get<string>('AUTH_STRICT_MODE', 'true') !== 'false';
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const requireAuth = this.reflector.getAllAndOverride<boolean>(
      REQUIRE_AUTH_KEY,
      [context.getHandler(), context.getClass()],
    );

    const request = context.switchToHttp().getRequest<{
      url?: string;
      path?: string;
      headers: Record<string, string | string[] | undefined>;
      query: Record<string, string | undefined>;
      params?: Record<string, string | undefined>;
      body?: Record<string, unknown>;
      user?: CurrentUserPayload;
    }>();

    const authHeader = request.headers?.authorization;
    const rawHeader = Array.isArray(authHeader) ? authHeader[0] : authHeader;

    if (!rawHeader || !rawHeader.startsWith('Bearer ')) {
      if (requireAuth || this.strictMode) {
        throw new UnauthorizedException(
          'Missing or invalid Authorization Bearer token',
        );
      }
      return true;
    }

    const token = rawHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new UnauthorizedException('Empty Bearer token');
    }

    const payload = await this.identityClient.verifyToken(token, 'access');
    const pscUser = await this.authService.resolveUserFromPayload(payload);

    const currentUser: CurrentUserPayload = {
      id: pscUser.id,
      email: pscUser.email,
      pscId: pscUser.pscId,
      roles: [pscUser.role],
    };

    request.user = currentUser;

    const isPlatformAdmin = currentUser.roles.includes(
      UserRole.D_DEGREE_INTERNAL_ADMIN,
    );

    if (!isPlatformAdmin && pscUser.pscId) {
      // 1. Query parameter tenant isolation (`?pscId=...`)
      if (request.query) {
        if (request.query.pscId && request.query.pscId !== pscUser.pscId) {
          throw new ForbiddenException(
            'Cross-tenant access denied: query pscId does not match authenticated PSC account',
          );
        }
        if (!request.query.pscId) {
          request.query.pscId = pscUser.pscId;
        }
      }

      // 2. Route parameter tenant isolation (`/psc/:id/...` or `:pscId`)
      const routePath = request.path || request.url || '';
      if (request.params) {
        if (request.params.pscId && request.params.pscId !== pscUser.pscId) {
          throw new ForbiddenException(
            'Cross-tenant access denied: route pscId does not match authenticated PSC account',
          );
        }
        if (
          routePath.includes('/psc/') &&
          !routePath.includes('/admin/psc/') &&
          request.params.id &&
          request.params.id !== pscUser.pscId
        ) {
          throw new ForbiddenException(
            'Cross-tenant access denied: PSC resource ID does not match authenticated PSC account',
          );
        }
      }

      // 3. Request body tenant isolation (`body.pscId`)
      if (
        request.body &&
        typeof request.body === 'object' &&
        typeof request.body.pscId === 'string' &&
        request.body.pscId !== pscUser.pscId
      ) {
        throw new ForbiddenException(
          'Cross-tenant access denied: body pscId does not match authenticated PSC account',
        );
      }
    }

    return true;
  }
}
