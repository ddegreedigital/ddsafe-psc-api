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
    const rawUrl = request.originalUrl || request.url || '';
    const url = rawUrl.toLowerCase();

    // 1. Enforce strict blacklisting of prohibited data for any PSC-scoped access
    for (const prohibited of this.PROHIBITED_PATHS) {
      if (url.includes(prohibited)) {
        this.logger.warn(
          `Security violation attempt: User ${user?.id || 'anonymous'} attempted access to prohibited path ${rawUrl}`,
        );

        const targetEstateId =
          (request.params?.estateId as string) ||
          (request.query?.estateId as string) ||
          (typeof request.body?.estateId === 'string'
            ? request.body.estateId
            : undefined) ||
          'estate-oderasafe';

        if (this.accessAuditService) {
          this.accessAuditService.recordAccess({
            pscId: user?.pscId || 'unknown',
            estateId: targetEstateId,
            authenticatedUser: user?.email || 'anonymous',
            resource: rawUrl,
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
    const requiredScope = this.reflector.getAllAndOverride<GrantScope>(
      REQUIRE_SCOPE_KEY,
      [context.getHandler(), context.getClass()],
    );

    // If no specific grant scope required, allow
    if (!requiredScope) {
      return true;
    }

    const estateIdRaw =
      request.params?.estateId ||
      request.query?.estateId ||
      request.body?.estateId;
    const estateId =
      typeof estateIdRaw === 'string' ? estateIdRaw : undefined;

    if (user?.principalType === 'PLATFORM_ADMIN') {
      return true;
    }

    if (user?.principalType === 'ESTATE_ADMIN') {
      if (estateId && user.estateId && estateId !== user.estateId) {
        throw new ForbiddenException(
          'Cross-estate access denied: estateId does not match authenticated Estate Admin',
        );
      }
      return true;
    }

    const denyWithAudit = (reason: string, grantId?: string): never => {
      this.accessAuditService?.recordAccess({
        pscId: user?.pscId || 'unknown',
        estateId: estateId || 'unspecified',
        grantId,
        authenticatedUser: user?.email || 'anonymous',
        resource: rawUrl,
        action: request.method,
        accessResult: 'DENIED',
        reason,
      });
      throw new ForbiddenException(reason);
    };

    // 2. Identify the target estateId from params, query, or body
    if (!estateId) {
      denyWithAudit(
        'Access denied: Estate identifier required for this operational resource',
      );
    }

    if (!user || !user.pscId) {
      denyWithAudit('Access denied: Request is not bound to a valid PSC');
    }

    // 3. Find active or latest grant matching pscId and estateId
    const activeGrant = await this.grantsPort.findActiveGrant(
      user.pscId!,
      estateId!,
    );
    const grant =
      activeGrant ||
      (await this.grantsPort.findGrantByEstate(estateId!, user.pscId!));

    if (!grant) {
      denyWithAudit(
        `Access denied: No active access grant found for estate ${estateId}`,
      );
    }

    // Rule 1: Grant has not been revoked
    if (grant!.status === GrantStatus.REVOKED || grant!.revokedAt) {
      denyWithAudit(
        `Access denied: Grant for estate ${estateId} has been revoked`,
        grant!.id,
      );
    }

    // Rule 2: Grant has not expired
    if (
      grant!.status === GrantStatus.EXPIRED ||
      new Date(grant!.expiresAt) <= new Date()
    ) {
      denyWithAudit(
        `Access denied: Grant for estate ${estateId} has expired`,
        grant!.id,
      );
    }

    if (grant!.status !== GrantStatus.ACTIVE) {
      denyWithAudit(
        `Access denied: Grant for estate ${estateId} is not active (${grant!.status})`,
        grant!.id,
      );
    }

    // Rule 3: Grant scope permits the requested resource
    if (!grant!.scopes.includes(requiredScope)) {
      denyWithAudit(
        `Access denied: Grant does not include required scope '${requiredScope}' for estate ${estateId}`,
        grant!.id,
      );
    }

    // Rule 4: Requested estate matches the estate in the grant
    if (grant!.estateId !== estateId) {
      denyWithAudit(
        'Access denied: Grant estate identifier mismatch',
        grant!.id,
      );
    }

    this.accessAuditService?.recordAccess({
      pscId: user.pscId!,
      estateId: estateId!,
      grantId: grant!.id,
      authenticatedUser: user.email || 'anonymous',
      resource: rawUrl,
      action: request.method,
      accessResult: 'ALLOWED',
    });

    // Attach verified grant to request for downstream handlers/audit
    (request as any).estateGrant = grant;

    return true;
  }
}
