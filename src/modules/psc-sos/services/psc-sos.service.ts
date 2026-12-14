import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { CurrentUserPayload } from '../../../common/decorators/current-user.decorator';
import { UserRole } from '../../../common/enums/role.enum';
import {
  GrantScope,
  toEstateScope,
} from '../../../common/enums/scope.enum';
import {
  GrantStatus,
  PscVerificationStatus,
} from '../../../common/enums/status.enum';
import { AccessAuditService } from '../../access-audit/services/access-audit.service';
import { AuthService } from '../../auth/services/auth.service';
import {
  EstateGrant,
  GRANTS_PORT,
  IGrantsPort,
} from '../../grants/interfaces/grants-port.interface';
import { IncidentsService } from '../../incidents/services/incidents.service';
import { PscCompanyService } from '../../psc-company/services/psc-company.service';
import {
  EstateAccessRequestRecord,
  PscSosInboxItem,
  PscSosInboxStatus,
} from '../../psc-integration/interfaces/estate-integration.interface';
import { EstateApiClientService } from '../../psc-integration/services/estate-api-client.service';
import { EstateSyncService } from '../../psc-integration/services/estate-sync.service';
import { SitesService } from '../../sites/services/sites.service';
import { WorkforceService } from '../../workforce/services/workforce.service';
import {
  AcknowledgeSosBackupDto,
  CreateEstateAccessRequestDto,
  DispatchSosBackupDto,
  RouteSosBackupRequestDto,
  SyncSiteDetailsDto,
} from '../dto/psc-sos.dto';

export interface RouteSosBackupResult {
  routed: boolean;
  deduplicated: boolean;
  reason?: string;
  item?: PscSosInboxItem;
}

@Injectable()
export class PscSosService {
  private readonly accessRequests = new Map<string, EstateAccessRequestRecord>();
  private readonly inbox = new Map<string, PscSosInboxItem>();

  constructor(
    private readonly estateApiClient: EstateApiClientService,
    private readonly estateSyncService: EstateSyncService,
    private readonly pscCompanyService: PscCompanyService,
    private readonly authService: AuthService,
    private readonly sitesService: SitesService,
    private readonly workforceService: WorkforceService,
    private readonly incidentsService: IncidentsService,
    private readonly accessAuditService: AccessAuditService,
    @Inject(GRANTS_PORT) private readonly grantsPort: IGrantsPort,
  ) {
    this.seedDefaults();
  }

  private seedDefaults(): void {
    const now = new Date();
    const seedItem: PscSosInboxItem = {
      id: 'sos-inbox-001',
      incidentId: 'inc-sos-estate-001',
      sosId: 'sos-estate-001',
      pscId: 'psc-secureforce-001',
      estateId: 'estate-oderasafe',
      estateName: 'OderaSafe Estate',
      grantId: 'grant-oderasafe-001',
      guardId: 'guard-001',
      guardName: 'Emeka Okafor',
      category: 'SECURITY_THREAT',
      status: 'PENDING',
      requestType: 'IMMEDIATE',
      requestedAt: now,
      location: {
        zone: 'North Gate',
        locationDescription: 'North Gate Perimeter Beat',
        latitude: 6.5244,
        longitude: 3.3792,
        siteAddress: '1 Odera Close, Off Lekki-Epe Expressway, Lagos',
      },
      relatedIncident: {
        id: 'inc-sos-estate-001',
        title: 'Armed perimeter breach attempt at North Gate',
        description:
          'Guard requested immediate PSC backup from the estate SOS flow.',
        severity: 'CRITICAL',
        status: 'ACTIVE',
        createdAt: now,
      },
      actionHistory: [
        {
          id: 'sos-act-001',
          action: 'BACKUP_REQUESTED',
          performedByUserId: 'guard-001',
          performedByEmail: 'guard.001@oderasafe.com',
          note: 'Immediate PSC backup requested during Guard SOS trigger',
          timestamp: now,
        },
      ],
    };

    this.inbox.set(seedItem.id, seedItem);
  }

  async submitAccessRequest(
    user: CurrentUserPayload,
    dto: CreateEstateAccessRequestDto,
    bearerToken?: string,
  ): Promise<EstateAccessRequestRecord> {
    if (!user.pscId) {
      throw new ForbiddenException(
        'Access denied: Caller is not bound to a PSC company',
      );
    }

    const requestedScopes = dto.requestedScopes.map((s) => toEstateScope(s));

    if (this.estateApiClient.isRemoteSyncEnabled && bearerToken) {
      await this.estateApiClient.submitAccessRequestAsUser(bearerToken, {
        pscId: user.pscId,
        estateId: dto.estateId,
        contractId: dto.contractId,
        requestedScopes,
        note: dto.note,
      });
    }

    const now = new Date();
    const record: EstateAccessRequestRecord = {
      id: `req-${crypto.randomUUID()}`,
      pscId: user.pscId,
      estateId: dto.estateId,
      contractId: dto.contractId,
      requestedScopes,
      note: dto.note,
      requestedByUserId: user.id,
      requestedByEmail: user.email,
      status: 'PENDING',
      createdAt: now,
      updatedAt: now,
    };

    this.accessRequests.set(record.id, record);
    return record;
  }

  async listAccessRequests(
    pscId: string,
    estateId?: string,
  ): Promise<EstateAccessRequestRecord[]> {
    const filtered = Array.from(this.accessRequests.values()).filter(
      (req) => req.pscId === pscId && (!estateId || req.estateId === estateId),
    );

    const enriched = await Promise.all(
      filtered.map(async (req) => {
        if (req.status === 'PENDING') {
          const activeGrant = await this.grantsPort.findActiveGrant(
            pscId,
            req.estateId,
          );
          if (activeGrant) {
            return { ...req, status: 'APPROVED' as const };
          }
        }
        return req;
      }),
    );

    return enriched.sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    );
  }

  async listAccessGrants(
    pscId: string,
    estateId?: string,
  ): Promise<EstateGrant[]> {
    const grants = await this.grantsPort.listGrantsForPsc(pscId);
    if (estateId) {
      return grants.filter((g) => g.estateId === estateId);
    }
    return grants;
  }

  async syncSiteDetails(pscId: string, dto: SyncSiteDetailsDto) {
    const site = await this.sitesService.findById(pscId, dto.siteId);
    const outboxJob = await this.estateSyncService.enqueueSiteDetailsSync(site);
    return {
      siteId: site.id,
      estateId: site.estateId,
      outboxJob,
    };
  }

  listSiteDetails(pscId: string, estateId?: string) {
    return this.estateSyncService.listSyncedSiteDetails(pscId, estateId);
  }

  async routeSosBackupRequest(
    dto: RouteSosBackupRequestDto,
  ): Promise<RouteSosBackupResult> {
    const existing = this.findInboxItemByIncident(dto.pscId, dto.incidentId);
    if (existing) {
      const activeGrant = await this.grantsPort.findActiveGrant(
        dto.pscId,
        dto.estateId,
      );
      return {
        routed: true,
        deduplicated: true,
        item: activeGrant
          ? this.applyScopeRedaction(existing, activeGrant)
          : undefined,
      };
    }

    const deny = (reason: string, grantId?: string): RouteSosBackupResult => {
      this.accessAuditService.recordAccess({
        pscId: dto.pscId,
        estateId: dto.estateId,
        grantId,
        authenticatedUser: dto.guardName || dto.guardId,
        resource: '/api/v1/psc/integration/sos-backup-requests',
        action: 'ROUTE_SOS_BACKUP',
        accessResult: 'DENIED',
        reason,
      });
      return {
        routed: false,
        deduplicated: false,
        reason,
      };
    };

    if (dto.estateSosSubscriptionActive === false) {
      return deny('Estate SOS subscription is not active');
    }

    let company;
    try {
      company = await this.pscCompanyService.findById(dto.pscId);
    } catch {
      return deny(`PSC company ${dto.pscId} not found`);
    }

    if (
      company.verificationStatus !== PscVerificationStatus.VERIFIED ||
      !company.isActivated
    ) {
      return deny('PSC company is not verified and active');
    }

    const members = await this.authService.listUsers(dto.pscId);
    const hasActiveSupremeGuard = members.some(
      (m) => m.isActive && m.role === UserRole.SUPREME_GUARD,
    );
    if (!hasActiveSupremeGuard) {
      return deny('No active PSC Supreme Guard found for company');
    }

    const grant = await this.grantsPort.findActiveGrant(dto.pscId, dto.estateId);
    if (
      !grant ||
      grant.status !== GrantStatus.ACTIVE ||
      Boolean(grant.revokedAt) ||
      new Date(grant.expiresAt) <= new Date()
    ) {
      return deny('No active unexpired estate access grant found');
    }

    if (!grant.scopes.includes(GrantScope.SOS_LOCATION)) {
      return deny(
        'Estate access grant does not include required SOS_LOCATION scope',
        grant.id,
      );
    }

    const now = new Date();
    const syncedSite = this.estateSyncService.listSyncedSiteDetails(
      dto.pscId,
      dto.estateId,
    )[0];

    const newItem: PscSosInboxItem = {
      id: `sos-inbox-${crypto.randomUUID()}`,
      incidentId: dto.incidentId,
      sosId: dto.sosId || `sos-${dto.incidentId}`,
      pscId: dto.pscId,
      estateId: dto.estateId,
      estateName: dto.estateName,
      grantId: grant.id,
      guardId: dto.guardId,
      guardName: dto.guardName,
      category: dto.category,
      status: 'PENDING',
      requestType: dto.requestType || 'IMMEDIATE',
      requestedAt: now,
      location: dto.location
        ? {
            zone: dto.location.zone,
            locationDescription: dto.location.locationDescription,
            latitude: dto.location.latitude,
            longitude: dto.location.longitude,
            siteAddress: syncedSite?.address,
            dispatchInstructions: syncedSite?.dispatchInstructions,
          }
        : syncedSite
          ? {
              siteAddress: syncedSite.address,
              dispatchInstructions: syncedSite.dispatchInstructions,
            }
          : undefined,
      relatedIncident: dto.relatedIncident
        ? {
            id: dto.relatedIncident.id,
            title: dto.relatedIncident.title,
            description: dto.relatedIncident.description,
            severity: dto.relatedIncident.severity,
            status: dto.relatedIncident.status,
            createdAt: now,
          }
        : undefined,
      actionHistory: [
        {
          id: `sos-act-${crypto.randomUUID()}`,
          action: 'BACKUP_REQUESTED',
          performedByUserId: dto.guardId,
          performedByEmail: dto.guardName || dto.guardId,
          note:
            dto.requestType === 'LATER'
              ? 'Follow-up PSC backup requested for active SOS'
              : 'Immediate PSC backup requested during Guard SOS trigger',
          timestamp: now,
        },
      ],
    };

    this.inbox.set(newItem.id, newItem);

    this.accessAuditService.recordAccess({
      pscId: dto.pscId,
      estateId: dto.estateId,
      grantId: grant.id,
      authenticatedUser: dto.guardName || dto.guardId,
      resource: '/api/v1/psc/integration/sos-backup-requests',
      action: 'ROUTE_SOS_BACKUP',
      accessResult: 'ALLOWED',
    });

    return {
      routed: true,
      deduplicated: false,
      item: this.applyScopeRedaction(newItem, grant),
    };
  }

  async listInbox(
    user: CurrentUserPayload,
    status?: PscSosInboxStatus,
    bearerToken?: string,
  ): Promise<PscSosInboxItem[]> {
    const company = await this.verifyInboxReadAccess(user, true);
    if (
      company.verificationStatus !== PscVerificationStatus.VERIFIED ||
      !company.isActivated
    ) {
      return [];
    }

    if (this.estateApiClient.isRemoteSyncEnabled && bearerToken) {
      const remoteResponse = await this.estateApiClient.fetchSosInboxAsUser(
        bearerToken,
        status,
      );
      const remoteItems = this.extractRemoteInboxItems(
        remoteResponse,
        user.pscId!,
      );
      for (const remoteItem of remoteItems) {
        if (!this.inbox.has(remoteItem.id)) {
          this.inbox.set(remoteItem.id, remoteItem);
        }
      }
    }

    const candidates = Array.from(this.inbox.values()).filter(
      (item) =>
        item.pscId === user.pscId && (!status || item.status === status),
    );

    const visibleItems: PscSosInboxItem[] = [];
    if (candidates.length > 0) {
      await this.grantsPort.listGrantsForPsc(user.pscId!);
      const filteredList = await Promise.all(
        candidates.map((item) =>
          this.filterItemByGrant(user, item, 'GET_INBOX'),
        ),
      );
      for (const filtered of filteredList) {
        if (filtered) {
          visibleItems.push(filtered);
        }
      }
    }

    return visibleItems.sort(
      (a, b) =>
        new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime(),
    );
  }

  async getInboxItem(
    user: CurrentUserPayload,
    itemId: string,
  ): Promise<PscSosInboxItem> {
    await this.verifyInboxReadAccess(user);

    const item = this.findInboxItemOrThrow(user.pscId!, itemId);
    const filtered = await this.filterItemByGrant(
      user,
      item,
      'GET_INBOX_ITEM',
    );
    if (!filtered) {
      throw new ForbiddenException(
        'Access denied: Estate grant has been revoked, expired, or lacks SOS_LOCATION scope',
      );
    }
    return filtered;
  }

  async acknowledgeInboxItem(
    user: CurrentUserPayload,
    itemId: string,
    dto: AcknowledgeSosBackupDto,
    bearerToken?: string,
  ): Promise<PscSosInboxItem> {
    await this.verifySupremeGuardAccess(user);

    const item = this.findInboxItemOrThrow(user.pscId!, itemId);
    const grant = await this.requireActiveSosGrant(
      user,
      item.estateId,
      'ACKNOWLEDGE_SOS_BACKUP',
    );

    if (this.estateApiClient.isRemoteSyncEnabled && bearerToken) {
      await this.estateApiClient.acknowledgeSosInboxItemAsUser(
        bearerToken,
        itemId,
        { note: dto.note },
      );
    }

    const now = new Date();
    if (item.status === 'PENDING') {
      item.status = 'ACKNOWLEDGED';
    }
    item.acknowledgedAt = item.acknowledgedAt || now;
    item.acknowledgedBy = item.acknowledgedBy || user.email;
    item.actionHistory.push({
      id: `sos-act-${crypto.randomUUID()}`,
      action: 'ACKNOWLEDGED',
      performedByUserId: user.id,
      performedByEmail: user.email,
      note: dto.note,
      timestamp: now,
    });

    this.inbox.set(item.id, item);
    return this.applyScopeRedaction(item, grant);
  }

  async dispatchInboxItem(
    user: CurrentUserPayload,
    itemId: string,
    dto: DispatchSosBackupDto,
    bearerToken?: string,
  ): Promise<PscSosInboxItem> {
    await this.verifySupremeGuardAccess(user);

    const item = this.findInboxItemOrThrow(user.pscId!, itemId);
    const grant = await this.requireActiveSosGrant(
      user,
      item.estateId,
      'DISPATCH_SOS_BACKUP',
    );

    let backupGuardName: string | undefined;
    if (dto.backupGuardId) {
      const backupGuard = await this.workforceService.findById(
        user.pscId!,
        dto.backupGuardId,
      );
      if (!backupGuard.isEligibleForDeployment) {
        throw new BadRequestException(
          `Selected backup guard ${backupGuard.firstName} ${backupGuard.lastName} is not eligible for deployment: ${backupGuard.ineligibilityReasons.join('; ')}`,
        );
      }
      backupGuardName = `${backupGuard.firstName} ${backupGuard.lastName}`;
      item.backupGuardId = dto.backupGuardId;
      item.backupGuardName = backupGuardName;

      // Mirror into local PSC incident dispatch log if a local record exists for this incident
      try {
        await this.incidentsService.findById(user.pscId!, item.incidentId);
        await this.incidentsService.dispatchBackup(
          user.pscId!,
          item.incidentId,
          {
            backupGuardId: dto.backupGuardId,
            dispatchNotes: dto.note,
          },
          user.email,
        );
      } catch (err) {
        if (!(err instanceof NotFoundException)) {
          throw err;
        }
      }
    }

    if (this.estateApiClient.isRemoteSyncEnabled && bearerToken) {
      await this.estateApiClient.dispatchSosInboxItemAsUser(
        bearerToken,
        itemId,
        { note: dto.note },
      );
    }

    const now = new Date();
    item.status = 'DISPATCHED';
    item.dispatchedAt = now;
    item.dispatchedBy = user.email;
    item.dispatchNote = dto.note;
    item.actionHistory.push({
      id: `sos-act-${crypto.randomUUID()}`,
      action: 'DISPATCHED',
      performedByUserId: user.id,
      performedByEmail: user.email,
      note: dto.note,
      backupGuardId: dto.backupGuardId,
      backupGuardName,
      timestamp: now,
    });

    this.inbox.set(item.id, item);
    return this.applyScopeRedaction(item, grant);
  }

  private async verifyInboxReadAccess(
    user: CurrentUserPayload,
    allowUnactivatedRead = false,
  ) {
    return this.verifyPscSosUserAccess(
      user,
      [UserRole.SUPREME_GUARD, UserRole.PSC_SUPER_ADMIN, UserRole.PSC_ADMIN],
      'Access denied: Active PSC Supreme Guard, Super-Admin, or Admin membership is required',
      allowUnactivatedRead,
    );
  }

  private async verifySupremeGuardAccess(
    user: CurrentUserPayload,
  ): Promise<void> {
    await this.verifyPscSosUserAccess(
      user,
      [UserRole.SUPREME_GUARD],
      'Access denied: Active PSC Supreme Guard membership is required',
    );
  }

  private async verifyPscSosUserAccess(
    user: CurrentUserPayload,
    allowedRoles: UserRole[],
    roleDenialMessage: string,
    allowUnactivatedRead = false,
  ) {
    if (
      user.principalType !== 'PSC_USER' ||
      !user.pscId ||
      !user.roles.some((r) => allowedRoles.includes(r))
    ) {
      throw new ForbiddenException(roleDenialMessage);
    }

    const [company, dbUser] = await Promise.all([
      this.pscCompanyService.findById(user.pscId),
      this.authService.findById(user.id),
    ]);

    if (
      company.verificationStatus === PscVerificationStatus.SUSPENDED ||
      company.verificationStatus === PscVerificationStatus.REJECTED
    ) {
      throw new ForbiddenException(
        'Access denied: PSC company is suspended or not active',
      );
    }

    if (
      !allowUnactivatedRead &&
      (company.verificationStatus !== PscVerificationStatus.VERIFIED ||
        !company.isActivated)
    ) {
      throw new ForbiddenException(
        'Access denied: PSC company is suspended or not active',
      );
    }

    if (!dbUser || !dbUser.isActive || !allowedRoles.includes(dbUser.role)) {
      throw new ForbiddenException(
        'Access denied: PSC membership is suspended, revoked, or lacks required SOS role',
      );
    }

    return company;
  }

  private async filterItemByGrant(
    user: CurrentUserPayload,
    item: PscSosInboxItem,
    actionLabel: string,
  ): Promise<PscSosInboxItem | null> {
    const grant = await this.grantsPort.findActiveGrant(
      user.pscId!,
      item.estateId,
    );

    if (
      !grant ||
      grant.status !== GrantStatus.ACTIVE ||
      Boolean(grant.revokedAt) ||
      new Date(grant.expiresAt) <= new Date() ||
      !grant.scopes.includes(GrantScope.SOS_LOCATION)
    ) {
      this.accessAuditService.recordAccess({
        pscId: user.pscId!,
        estateId: item.estateId,
        grantId: grant?.id,
        authenticatedUser: user.email,
        resource: '/api/v1/psc/sos/inbox',
        action: actionLabel,
        accessResult: 'DENIED',
        reason:
          'Estate grant is missing, revoked, expired, or lacks SOS_LOCATION scope',
      });
      return null;
    }

    this.accessAuditService.recordAccess({
      pscId: user.pscId!,
      estateId: item.estateId,
      grantId: grant.id,
      authenticatedUser: user.email,
      resource: '/api/v1/psc/sos/inbox',
      action: actionLabel,
      accessResult: 'ALLOWED',
    });

    return this.applyScopeRedaction(item, grant);
  }

  private async requireActiveSosGrant(
    user: CurrentUserPayload,
    estateId: string,
    actionLabel: string,
  ): Promise<EstateGrant> {
    const grant = await this.grantsPort.findActiveGrant(user.pscId!, estateId);

    if (
      !grant ||
      grant.status !== GrantStatus.ACTIVE ||
      Boolean(grant.revokedAt) ||
      new Date(grant.expiresAt) <= new Date() ||
      !grant.scopes.includes(GrantScope.SOS_LOCATION)
    ) {
      this.accessAuditService.recordAccess({
        pscId: user.pscId!,
        estateId,
        grantId: grant?.id,
        authenticatedUser: user.email,
        resource: '/api/v1/psc/sos/inbox',
        action: actionLabel,
        accessResult: 'DENIED',
        reason:
          'Estate grant is missing, revoked, expired, or lacks SOS_LOCATION scope',
      });
      throw new ForbiddenException(
        'Access denied: Estate grant has been revoked, expired, or lacks SOS_LOCATION scope',
      );
    }

    this.accessAuditService.recordAccess({
      pscId: user.pscId!,
      estateId,
      grantId: grant.id,
      authenticatedUser: user.email,
      resource: '/api/v1/psc/sos/inbox',
      action: actionLabel,
      accessResult: 'ALLOWED',
    });

    return grant;
  }

  private applyScopeRedaction(
    item: PscSosInboxItem,
    grant: EstateGrant,
  ): PscSosInboxItem {
    const hasSosLocation = grant.scopes.includes(GrantScope.SOS_LOCATION);
    const hasIncidents = grant.scopes.includes(GrantScope.INCIDENTS);

    return {
      ...item,
      location: hasSosLocation
        ? item.location
          ? { ...item.location }
          : undefined
        : undefined,
      relatedIncident: hasIncidents
        ? item.relatedIncident
          ? { ...item.relatedIncident }
          : undefined
        : undefined,
      actionHistory: [...item.actionHistory],
    };
  }

  private findInboxItemByIncident(
    pscId: string,
    incidentId: string,
  ): PscSosInboxItem | undefined {
    for (const item of this.inbox.values()) {
      if (item.pscId === pscId && item.incidentId === incidentId) {
        return item;
      }
    }
    return undefined;
  }

  private findInboxItemOrThrow(pscId: string, itemId: string): PscSosInboxItem {
    const item = this.inbox.get(itemId);
    if (!item || item.pscId !== pscId) {
      throw new NotFoundException(
        `SOS inbox item ${itemId} not found for this PSC`,
      );
    }
    return item;
  }

  private extractRemoteInboxItems(
    response: unknown,
    fallbackPscId: string,
  ): PscSosInboxItem[] {
    const list = Array.isArray(response)
      ? response
      : response &&
          typeof response === 'object' &&
          Array.isArray((response as { data?: unknown }).data)
        ? (response as { data: unknown[] }).data
        : [];

    return list
      .filter((entry): entry is Record<string, unknown> =>
        Boolean(entry && typeof entry === 'object'),
      )
      .map((raw) => ({
        id: String(raw.id),
        incidentId: String(raw.incidentId || raw.id),
        sosId: String(raw.sosId || raw.id),
        pscId: String(raw.pscId || fallbackPscId),
        estateId: String(raw.estateId),
        estateName: raw.estateName ? String(raw.estateName) : undefined,
        grantId: String(raw.grantId || ''),
        guardId: String(raw.guardId || ''),
        guardName: raw.guardName ? String(raw.guardName) : undefined,
        category: raw.category ? String(raw.category) : undefined,
        status: (raw.status as PscSosInboxStatus) || 'PENDING',
        requestType: raw.requestType === 'LATER' ? 'LATER' : 'IMMEDIATE',
        requestedAt: raw.requestedAt
          ? new Date(String(raw.requestedAt))
          : new Date(),
        acknowledgedAt: raw.acknowledgedAt
          ? new Date(String(raw.acknowledgedAt))
          : undefined,
        acknowledgedBy: raw.acknowledgedBy
          ? String(raw.acknowledgedBy)
          : undefined,
        dispatchedAt: raw.dispatchedAt
          ? new Date(String(raw.dispatchedAt))
          : undefined,
        dispatchedBy: raw.dispatchedBy
          ? String(raw.dispatchedBy)
          : undefined,
        dispatchNote: raw.dispatchNote ? String(raw.dispatchNote) : undefined,
        location:
          raw.location && typeof raw.location === 'object'
            ? (raw.location as PscSosInboxItem['location'])
            : undefined,
        relatedIncident:
          raw.relatedIncident && typeof raw.relatedIncident === 'object'
            ? (raw.relatedIncident as PscSosInboxItem['relatedIncident'])
            : undefined,
        actionHistory: Array.isArray(raw.actionHistory)
          ? (raw.actionHistory as PscSosInboxItem['actionHistory'])
          : [],
      }));
  }
}
