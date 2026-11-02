import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { REQUIRE_SCOPE_KEY } from '../decorators/scope.decorator';
import { GrantScope } from '../enums/scope.enum';
import { CurrentUserPayload } from '../decorators/current-user.decorator';
import { GRANTS_PORT, IGrantsPort } from '../../modules/grants/interfaces/grants-port.interface';
import { GrantStatus } from '../enums/status.enum';
import { AccessAuditService } from '../../modules/access-audit/services/access-audit.service';
import { Optional } from '@nestjs/common';

@Injectable()
export class EstateGrantGuard implements CanActivate {
  private readonly logger = new Logger(EstateGrantGuard.name);

  // Explicitly prohibited endpoints from spec lines 506-510
  private readonly PROHIBITED_PATHS = [
    '/wallet',
    '/levies',
    '/community',
    '/kyc',
  ];

  constructor(
    private reflector: Reflector,
    @Inject(GRANTS_PORT) private grantsPort: IGrantsPort,
    @Optional() private accessAuditService?: AccessAuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const user = (request as any).user as CurrentUserPayload;
    const url = request.url.toLowerCase();

    // 1. Enforce strict blacklisting of prohibited data for any PSC-scoped access
    for (const prohibited of this.PROHIBITED_PATHS) {
      if (url.includes(prohibited)) {
        this.logger.warn(
          `Security violation attempt: User ${user?.id || 'anonymous'} attempted access to prohibited path ${url}`,
        );

        if (this.accessAuditService) {
          this.accessAuditService.recordAccess({
            pscId: user?.pscId || 'unknown',
            estateId: (request.params?.estateId as string) || 'global',
            authenticatedUser: user?.email || 'anonymous',
            resource: url,
            action: request.method,
            accessResult: 'DENIED',
            reason: `Attempted access to blacklisted resource: ${prohibited}`,
          });
        }

        throw new ForbiddenException(
          'Access forbidden: PSC access is strictly prohibited from resident financial, community, and full KYC records.',
        );
      }
    }

    // Check if the endpoint requires an estate grant scope
    const requiredScope = this.reflector.getAllAndOverride<GrantScope>(REQUIRE_SCOPE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // If no specific grant scope required, allow
    if (!requiredScope) {
      return true;
    }

    // 2. Identify the target estateId from params, query, or body
    const estateId =
      request.params.estateId ||
      request.query.estateId ||
      request.body?.estateId;

    if (!estateId) {
      throw new ForbiddenException(
        'Access denied: Estate identifier required for this operational resource',
      );
    }

    if (!user || !user.pscId) {
      throw new ForbiddenException('Access denied: Request is not bound to a valid PSC');
    }

    // 3. Find active grant matching pscId and estateId
    const grant = await this.grantsPort.findActiveGrant(user.pscId, estateId as string);

    if (!grant) {
      throw new ForbiddenException(
        `Access denied: No active access grant found for estate ${estateId}`,
      );
    }

    // Rule 1: Grant has not been revoked
    if (grant.status === GrantStatus.REVOKED) {
      throw new ForbiddenException(
        `Access denied: Grant for estate ${estateId} has been revoked`,
      );
    }

    // Rule 2: Grant has not expired
    if (new Date(grant.expiresAt) <= new Date()) {
      throw new ForbiddenException(
        `Access denied: Grant for estate ${estateId} has expired`,
      );
    }

    // Rule 3: Grant scope permits the requested resource
    if (!grant.scopes.includes(requiredScope)) {
      throw new ForbiddenException(
        `Access denied: Grant does not include required scope '${requiredScope}' for estate ${estateId}`,
      );
    }

    // Rule 4: Requested estate matches the estate in the grant
    if (grant.estateId !== estateId) {
      throw new ForbiddenException(
        'Access denied: Grant estate identifier mismatch',
      );
    }

    // Attach verified grant to request for downstream handlers/audit
    (request as any).estateGrant = grant;

    return true;
  }
}
