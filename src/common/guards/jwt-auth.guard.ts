import {
  BadRequestException,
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
import { AuthService } from '../../modules/auth/services/auth.service';
import { IdentityClientService } from '../../modules/auth/services/identity-client.service';

const PSC_COMPANY_SUBROUTES = new Set([
  'verify-cac',
  'verification',
  'eligibility',
  'activate',
  'verify-nscdc',
]);

const PSC_STATIC_SUBRESOURCES = new Set([
  'register',
  'qoreid',
  'inspectors',
  'hr-users',
  'finance-users',
  'uploads',
  'inspector-feedback',
  'candidates',
  'leaves',
  'overtime',
  'payroll',
  'firearms',
  'welfare',
  'clients',
  'estates',
  'client-comms',
  'client-ratings',
  'sla',
  'sla-breaches',
  'ndpa',
  'ndpa-access-log',
  'access-requests',
  'access-grants',
  'site-details',
  'sos',
  'integration',
]);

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

  private isPscCompanyIdRoute(routePath: string): boolean {
    const cleanPath = routePath.split('?')[0];
    const match = cleanPath.match(/\/psc\/([^/]+)(?:\/([^/]+))?\/?$/);
    if (!match) {
      return false;
    }
    const [, firstSegment, secondSegment] = match;
    if (!firstSegment || PSC_STATIC_SUBRESOURCES.has(firstSegment)) {
      return false;
    }
    if (!secondSegment) {
      return true;
    }
    return PSC_COMPANY_SUBROUTES.has(secondSegment);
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

    const payload = await this.identityClient.verifyToken(
      token,
      'access',
      this.identityClient.allowedGuardAudiences,
    );
    const currentUser = await this.authService.authenticateTokenPayload(
      token,
      payload,
    );

    request.user = currentUser;

    const routePath = request.path || request.url || '';

    // 1. Platform Admins bypass PSC tenant scoping, but must specify pscId explicitly on tenant routes
    if (currentUser.principalType === 'PLATFORM_ADMIN') {
      const cleanPath = routePath.split('?')[0];
      const isPlatformOrEstateOrProfileRoute =
        cleanPath.includes('/admin/') ||
        cleanPath.includes('/estates/') ||
        cleanPath.endsWith('/auth/me') ||
        cleanPath.endsWith('/auth/logout') ||
        cleanPath.endsWith('/auth/change-password') ||
        cleanPath.includes('/uploads');
      const hasExplicitPscTarget = Boolean(
        request.query?.pscId ||
          request.params?.pscId ||
          (this.isPscCompanyIdRoute(cleanPath) && request.params?.id) ||
          (request.body &&
            typeof request.body === 'object' &&
            typeof request.body.pscId === 'string'),
      );
      if (!isPlatformOrEstateOrProfileRoute && !hasExplicitPscTarget) {
        throw new BadRequestException(
          'Platform Admin requests to tenant-scoped endpoints must explicitly specify pscId',
        );
      }
      return true;
    }

    // 2. Estate Admins are restricted to estate-scoped routes
    if (currentUser.principalType === 'ESTATE_ADMIN') {
      const cleanPath = routePath.split('?')[0];
      const isAllowedEstateRoute =
        cleanPath.includes('/estates/') ||
        cleanPath.includes('/reports') ||
        cleanPath.includes('/contracts') ||
        cleanPath.endsWith('/auth/me') ||
        cleanPath.endsWith('/auth/change-password') ||
        cleanPath.endsWith('/auth/logout') ||
        cleanPath.includes('/psc/client-ratings') ||
        cleanPath.includes('/psc/sla') ||
        cleanPath.includes('/psc/ndpa/retention/') ||
        cleanPath.endsWith('/psc/ndpa/retention');
      if (!isAllowedEstateRoute) {
        throw new ForbiddenException(
          'Access denied: Estate Admin tokens may only access estate-scoped endpoints',
        );
      }
      if (
        request.params?.estateId &&
        request.params.estateId !== currentUser.estateId
      ) {
        throw new ForbiddenException(
          'Cross-estate access denied: estateId does not match authenticated Estate Admin',
        );
      }
      if (
        request.query?.estateId &&
        currentUser.estateId &&
        request.query.estateId !== currentUser.estateId
      ) {
        throw new ForbiddenException(
          'Cross-estate access denied: query estateId does not match authenticated Estate Admin',
        );
      }
      if (
        request.body &&
        typeof request.body === 'object' &&
        typeof request.body.estateId === 'string' &&
        currentUser.estateId &&
        request.body.estateId !== currentUser.estateId
      ) {
        throw new ForbiddenException(
          'Cross-estate access denied: body estateId does not match authenticated Estate Admin',
        );
      }
      if (cleanPath.includes('/reports') && currentUser.estateId) {
        if (
          request.query?.clientEstateId &&
          request.query.clientEstateId !== currentUser.estateId
        ) {
          throw new ForbiddenException(
            'Cross-estate access denied: clientEstateId does not match authenticated Estate Admin',
          );
        }
        if (request.query) {
          request.query.clientEstateId = currentUser.estateId;
          if (!request.params?.id) {
            request.query.estateId = currentUser.estateId;
          }
        }
      } else if (
        (cleanPath.includes('/psc/client-ratings') ||
          cleanPath.includes('/psc/sla') ||
          cleanPath.endsWith('/psc/ndpa/retention')) &&
        currentUser.estateId &&
        request.query &&
        !request.query.estateId
      ) {
        request.query.estateId = currentUser.estateId;
      }
      return true;
    }

    // 3. PSC Users: enforce strict tenant isolation across query, route params, and body
    if (currentUser.principalType === 'PSC_USER' && currentUser.pscId) {
      if (request.query) {
        if (request.query.pscId && request.query.pscId !== currentUser.pscId) {
          throw new ForbiddenException(
            'Cross-tenant access denied: query pscId does not match authenticated PSC account',
          );
        }
        if (!request.query.pscId) {
          request.query.pscId = currentUser.pscId;
        }
      }

      if (request.params) {
        if (
          request.params.pscId &&
          request.params.pscId !== currentUser.pscId
        ) {
          throw new ForbiddenException(
            'Cross-tenant access denied: route pscId does not match authenticated PSC account',
          );
        }
        if (
          this.isPscCompanyIdRoute(routePath) &&
          request.params.id &&
          request.params.id !== currentUser.pscId
        ) {
          throw new ForbiddenException(
            'Cross-tenant access denied: PSC resource ID does not match authenticated PSC account',
          );
        }
      }

      if (
        request.body &&
        typeof request.body === 'object' &&
        typeof request.body.pscId === 'string' &&
        request.body.pscId !== currentUser.pscId
      ) {
        throw new ForbiddenException(
          'Cross-tenant access denied: body pscId does not match authenticated PSC account',
        );
      }
    }

    return true;
  }
}
