import { BadRequestException, ForbiddenException, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { APP_GUARD } from '@nestjs/core';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { PscCompanyModule } from '../../psc-company/psc-company.module';
import { PscSosController } from '../controllers/psc-sos.controller';
import { CurrentUserPayload } from '../../../common/decorators/current-user.decorator';
import { UserRole } from '../../../common/enums/role.enum';
import { GrantScope } from '../../../common/enums/scope.enum';
import {
  GrantStatus,
  PscVerificationStatus,
} from '../../../common/enums/status.enum';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { AccessAuditService } from '../../access-audit/services/access-audit.service';
import { AuthService } from '../../auth/services/auth.service';
import { IdentityClientService } from '../../auth/services/identity-client.service';
import { PrismaGrantsService } from '../../grants/services/prisma-grants.service';
import { IncidentsService } from '../../incidents/services/incidents.service';
import { PscCompanyService } from '../../psc-company/services/psc-company.service';
import { EstateApiClientService } from '../../psc-integration/services/estate-api-client.service';
import { EstateSyncService } from '../../psc-integration/services/estate-sync.service';
import { SitesService } from '../../sites/services/sites.service';
import { WorkforceService } from '../../workforce/services/workforce.service';
import { PscSosService } from './psc-sos.service';

describe('PscSosService - Access Requests, Scope Filtering & SOS Backup Inbox', () => {
  let configService: ConfigService;
  let prismaMock: PrismaService;
  let estateApiClient: EstateApiClientService;
  let estateSyncService: EstateSyncService;
  let authService: AuthService;
  let pscCompanyService: PscCompanyService;
  let sitesService: SitesService;
  let workforceService: WorkforceService;
  let grantsService: PrismaGrantsService;
  let incidentsService: IncidentsService;
  let accessAuditService: AccessAuditService;
  let pscSosService: PscSosService;

  const pscId = 'psc-secureforce-001';
  const estateId = 'estate-oderasafe';

  const superAdminUser: CurrentUserPayload = {
    id: 'user-psc-admin-001',
    email: 'admin@secureforce.ng',
    principalType: 'PSC_USER',
    pscId,
    roles: [UserRole.PSC_SUPER_ADMIN],
  };

  const supremeGuardUser: CurrentUserPayload = {
    id: 'user-psc-supreme-001',
    email: 'supreme.guard@secureforce.ng',
    principalType: 'PSC_USER',
    pscId,
    roles: [UserRole.SUPREME_GUARD],
  };

  beforeEach(() => {
    configService = new ConfigService({
      NODE_ENV: 'test',
      AUTH_LOCAL_FALLBACK_ENABLED: 'true',
      ESTATE_SYNC_ENABLED: 'false',
    });
    prismaMock = { isDbConnected: false } as unknown as PrismaService;
    const identityClient = new IdentityClientService(configService);
    estateApiClient = new EstateApiClientService(configService);
    estateSyncService = new EstateSyncService(estateApiClient);
    authService = new AuthService(
      prismaMock,
      identityClient,
      configService,
      undefined,
      estateSyncService,
    );
    pscCompanyService = new PscCompanyService(
      configService,
      prismaMock,
      authService,
      undefined,
      estateSyncService,
    );
    sitesService = new SitesService(prismaMock, estateSyncService);
    workforceService = new WorkforceService();
    grantsService = new PrismaGrantsService(prismaMock);
    incidentsService = new IncidentsService(workforceService, grantsService);
    accessAuditService = new AccessAuditService();

    pscSosService = new PscSosService(
      estateApiClient,
      estateSyncService,
      pscCompanyService,
      authService,
      sitesService,
      workforceService,
      incidentsService,
      accessAuditService,
      grantsService,
    );
  });

  it('submits a PENDING access request without granting SOS inbox access', async () => {
    await grantsService.revokeGrant(
      'grant-oderasafe-001',
      'estate.admin@oderasafe.com',
      'Reset before test',
    );

    const req = await pscSosService.submitAccessRequest(superAdminUser, {
      estateId,
      contractId: 'contract-oderasafe-001',
      requestedScopes: [GrantScope.SOS_LOCATION, GrantScope.INCIDENTS],
      note: 'Need SOS backup visibility',
    });

    expect(req.status).toBe('PENDING');
    expect(req.requestedScopes).toEqual(['SOS_LOCATION', 'INCIDENTS']);

    // Access request alone does NOT unlock SOS inbox
    const inbox = await pscSosService.listInbox(supremeGuardUser);
    expect(inbox).toHaveLength(0);
  });

  it('routes immediate and later SOS backup requests only when all checks pass and deduplicates repeats', async () => {
    // 1. Inactive SOS subscription -> denied and not routed
    const noSub = await pscSosService.routeSosBackupRequest({
      incidentId: 'inc-no-sub-1',
      pscId,
      estateId,
      guardId: 'guard-001',
      estateSosSubscriptionActive: false,
    });
    expect(noSub.routed).toBe(false);
    expect(noSub.reason).toContain('subscription');

    // 2. Grant missing SOS_LOCATION -> denied and not routed
    await grantsService.revokeGrant(
      'grant-oderasafe-001',
      'estate.admin@oderasafe.com',
      'Replace grant',
    );
    const guardsOnlyGrant = await grantsService.createGrant({
      pscId,
      estateId,
      contractId: 'contract-oderasafe-001',
      scopes: [GrantScope.GUARDS],
      expiresAt: new Date(Date.now() + 86_400_000),
      approvedBy: 'estate.admin@oderasafe.com',
    });

    const missingScope = await pscSosService.routeSosBackupRequest({
      incidentId: 'inc-no-scope-1',
      pscId,
      estateId,
      guardId: 'guard-001',
    });
    expect(missingScope.routed).toBe(false);
    expect(missingScope.reason).toContain('SOS_LOCATION');

    // 3. Grant with SOS_LOCATION (without INCIDENTS) -> routes and deduplicates
    await grantsService.revokeGrant(
      guardsOnlyGrant.id,
      'estate.admin@oderasafe.com',
      'Upgrade grant with SOS_LOCATION',
    );
    await grantsService.createGrant({
      pscId,
      estateId,
      contractId: 'contract-oderasafe-001',
      scopes: [GrantScope.SOS_LOCATION],
      expiresAt: new Date(Date.now() + 86_400_000),
      approvedBy: 'estate.admin@oderasafe.com',
    });

    const firstRoute = await pscSosService.routeSosBackupRequest({
      incidentId: 'inc-sos-later-1',
      pscId,
      estateId,
      guardId: 'guard-001',
      guardName: 'Emeka Okafor',
      requestType: 'LATER',
      location: { zone: 'West Gate', latitude: 6.525, longitude: 3.38 },
      relatedIncident: {
        id: 'inc-sos-later-1',
        title: 'Gate confrontation',
        severity: 'CRITICAL',
        status: 'ACTIVE',
      },
    });

    expect(firstRoute.routed).toBe(true);
    expect(firstRoute.deduplicated).toBe(false);
    expect(firstRoute.item?.location?.zone).toBe('West Gate');
    expect(firstRoute.item?.relatedIncident).toBeUndefined();

    const duplicateRoute = await pscSosService.routeSosBackupRequest({
      incidentId: 'inc-sos-later-1',
      pscId,
      estateId,
      guardId: 'guard-001',
      requestType: 'LATER',
    });
    expect(duplicateRoute.routed).toBe(true);
    expect(duplicateRoute.deduplicated).toBe(true);
  });

  it('filters location vs relatedIncident dynamically based on live grant scopes', async () => {
    await grantsService.revokeGrant(
      'grant-oderasafe-001',
      'estate.admin@oderasafe.com',
      'Test scope split',
    );
    const sosOnlyGrant = await grantsService.createGrant({
      pscId,
      estateId,
      contractId: 'contract-oderasafe-001',
      scopes: [GrantScope.SOS_LOCATION],
      expiresAt: new Date(Date.now() + 86_400_000),
      approvedBy: 'estate.admin@oderasafe.com',
    });

    const inboxSosOnly = await pscSosService.listInbox(supremeGuardUser);
    expect(inboxSosOnly).toHaveLength(1);
    expect(inboxSosOnly[0].location?.zone).toBe('North Gate');
    expect(inboxSosOnly[0].relatedIncident).toBeUndefined();

    await grantsService.revokeGrant(
      sosOnlyGrant.id,
      'estate.admin@oderasafe.com',
      'Upgrade with INCIDENTS scope',
    );
    await grantsService.createGrant({
      pscId,
      estateId,
      contractId: 'contract-oderasafe-001',
      scopes: [GrantScope.SOS_LOCATION, GrantScope.INCIDENTS],
      expiresAt: new Date(Date.now() + 86_400_000),
      approvedBy: 'estate.admin@oderasafe.com',
    });

    const inboxWithIncidents = await pscSosService.listInbox(supremeGuardUser);
    expect(inboxWithIncidents).toHaveLength(1);
    expect(inboxWithIncidents[0].relatedIncident?.id).toBe(
      'inc-sos-estate-001',
    );
  });

  it('immediately blocks inbox read and actions when grant expires, grant is revoked, or PSC is suspended', async () => {
    const item = await pscSosService.getInboxItem(
      supremeGuardUser,
      'sos-inbox-001',
    );
    expect(item.id).toBe('sos-inbox-001');

    // Expire grant
    await grantsService.extendGrant(
      'grant-oderasafe-001',
      new Date(Date.now() - 10_000),
    );
    expect(await pscSosService.listInbox(supremeGuardUser)).toHaveLength(0);
    await expect(
      pscSosService.getInboxItem(supremeGuardUser, 'sos-inbox-001'),
    ).rejects.toThrow(ForbiddenException);

    // Restore grant then suspend PSC company
    await grantsService.extendGrant(
      'grant-oderasafe-001',
      new Date(Date.now() + 86_400_000),
    );
    await pscCompanyService.setVerificationStatus(
      pscId,
      PscVerificationStatus.SUSPENDED,
    );
    await expect(pscSosService.listInbox(supremeGuardUser)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      pscSosService.acknowledgeInboxItem(supremeGuardUser, 'sos-inbox-001', {}),
    ).rejects.toThrow(ForbiddenException);

    // PSC_SUPER_ADMIN has read-only SOS inbox access; acknowledge/dispatch remain SUPREME_GUARD-only
    await pscCompanyService.setVerificationStatus(
      pscId,
      PscVerificationStatus.VERIFIED,
    );
    const superAdminInbox = await pscSosService.listInbox(superAdminUser);
    expect(superAdminInbox.length).toBeGreaterThanOrEqual(1);
    const superAdminItem = await pscSosService.getInboxItem(
      superAdminUser,
      'sos-inbox-001',
    );
    expect(superAdminItem.id).toBe('sos-inbox-001');
    await expect(
      pscSosService.acknowledgeInboxItem(superAdminUser, 'sos-inbox-001', {}),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      pscSosService.dispatchInboxItem(superAdminUser, 'sos-inbox-001', {
        backupGuardId: 'guard-001',
      }),
    ).rejects.toThrow(ForbiddenException);

    // PSC_ADMIN also has read-only SOS inbox access; acknowledge/dispatch remain SUPREME_GUARD-only
    const invitedPscAdmin = await authService.inviteUser(pscId, {
      fullName: 'PSC Ops Admin',
      email: 'ops.admin@secureforce.ng',
      phone: '+2348000000099',
      jobTitle: 'Operations Admin',
      role: UserRole.PSC_ADMIN,
    });
    const pscAdminUser: CurrentUserPayload = {
      id: invitedPscAdmin.user.id,
      email: invitedPscAdmin.user.email,
      principalType: 'PSC_USER',
      pscId,
      roles: [UserRole.PSC_ADMIN],
    };
    const pscAdminInbox = await pscSosService.listInbox(pscAdminUser);
    expect(pscAdminInbox.length).toBeGreaterThanOrEqual(1);
    const pscAdminItem = await pscSosService.getInboxItem(
      pscAdminUser,
      'sos-inbox-001',
    );
    expect(pscAdminItem.id).toBe('sos-inbox-001');
    await expect(
      pscSosService.acknowledgeInboxItem(pscAdminUser, 'sos-inbox-001', {}),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      pscSosService.dispatchInboxItem(pscAdminUser, 'sos-inbox-001', {
        backupGuardId: 'guard-001',
      }),
    ).rejects.toThrow(ForbiddenException);

    // Non-ops roles (e.g. FINANCE_MANAGER) remain blocked from SOS inbox reads
    await expect(
      pscSosService.listInbox({
        ...superAdminUser,
        roles: [UserRole.FINANCE_MANAGER],
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('acknowledges and dispatches backup with eligible guard validation and audit trail', async () => {
    const acked = await pscSosService.acknowledgeInboxItem(
      supremeGuardUser,
      'sos-inbox-001',
      { note: 'Commander reviewing CCTV and patrol proximity' },
    );
    expect(acked.status).toBe('ACKNOWLEDGED');
    expect(acked.acknowledgedBy).toBe(supremeGuardUser.email);

    // Ineligible guard throws BadRequestException
    await expect(
      pscSosService.dispatchInboxItem(supremeGuardUser, 'sos-inbox-001', {
        backupGuardId: 'guard-002',
      }),
    ).rejects.toThrow(BadRequestException);

    const dispatched = await pscSosService.dispatchInboxItem(
      supremeGuardUser,
      'sos-inbox-001',
      {
        backupGuardId: 'guard-001',
        note: 'Patrol team deployed to North Gate',
      },
    );
    expect(dispatched.status).toBe('DISPATCHED');
    expect(dispatched.backupGuardId).toBe('guard-001');
    expect(dispatched.dispatchNote).toBe('Patrol team deployed to North Gate');
    expect(
      dispatched.actionHistory.some((a) => a.action === 'DISPATCHED'),
    ).toBe(true);

    const audits = await accessAuditService.listAuditLogsForEstate(
      estateId,
      'ALLOWED',
    );
    expect(
      audits.some((a) => a.resource === '/api/v1/psc/sos/inbox'),
    ).toBe(true);
  });

  it('returns empty SOS inbox for VERIFIED but unactivated PSC companies while still blocking SUSPENDED/REJECTED', async () => {
    const onboardingPsc = await pscCompanyService.register({
      legalCompanyName: 'Bobo Security Services Ltd',
      tradingName: 'Bobo',
      companyRegistrationNumber: 'RC-7788991',
      nscdcLicenceNumber: 'NSCDC/2026/888',
      businessEmail: 'ops@bobo.ng',
      businessPhone: '+2348091112233',
      country: 'Nigeria',
      state: 'Lagos',
      city: 'Lekki',
      businessAddress: '10 Admiralty Road, Lekki',
      adminFullName: 'Bobo Admin',
      adminJobTitle: 'Managing Director',
      adminEmail: 'bobo.admin@bobo.ng',
      adminPhone: '+2348091112234',
      adminPassword: 'StrongPassword#2026',
      termsAccepted: true,
      privacyPolicyAccepted: true,
    });

    const adminUser = onboardingPsc.adminUser as { id: string; email: string };
    const boboPayload: CurrentUserPayload = {
      id: adminUser.id,
      email: adminUser.email,
      principalType: 'PSC_USER',
      pscId: onboardingPsc.id,
      roles: [UserRole.PSC_SUPER_ADMIN],
    };

    expect(onboardingPsc.isActivated).toBe(false);
    const inbox = await pscSosService.listInbox(boboPayload);
    expect(inbox).toEqual([]);

    await pscCompanyService.setVerificationStatus(
      onboardingPsc.id,
      PscVerificationStatus.SUSPENDED,
    );
    await expect(pscSosService.listInbox(boboPayload)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('routes GET /api/v1/psc/access-grants to PscSosController before /psc/:id through JwtAuthGuard', async () => {
    @Module({
      controllers: [PscSosController],
      providers: [{ provide: PscSosService, useValue: pscSosService }],
    })
    class TestSosRouteModule {}

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              NODE_ENV: 'test',
              AUTH_LOCAL_FALLBACK_ENABLED: 'true',
              ESTATE_SYNC_ENABLED: 'false',
              JWT_SECRET: 'test-only-ephemeral-secret-not-for-staging-or-prod',
            }),
          ],
        }),
        TestSosRouteModule,
        PscCompanyModule,
      ],
      providers: [
        { provide: AuthService, useValue: authService },
        {
          provide: IdentityClientService,
          useValue: new IdentityClientService(
            new ConfigService({
              NODE_ENV: 'test',
              AUTH_LOCAL_FALLBACK_ENABLED: 'true',
              JWT_SECRET: 'test-only-ephemeral-secret-not-for-staging-or-prod',
            }),
          ),
        },
        RolesGuard,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    })
      .overrideProvider(PscCompanyService)
      .useValue(pscCompanyService)
      .compile();

    const app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();

    try {
      const localIdentity = moduleRef.get(IdentityClientService);
      const token = localIdentity.signLocalToken({
        sub: 'user-psc-admin-001',
        email: 'admin@secureforce.ng',
        aud: 'psc',
        ptype: 'PSC_USER',
        pscId,
        role: UserRole.PSC_SUPER_ADMIN,
        roles: [UserRole.PSC_SUPER_ADMIN],
        type: 'access',
      });

      const res = await request(app.getHttpServer())
        .get(`/api/v1/psc/access-grants?pscId=${pscId}`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
    } finally {
      await app.close();
    }
  }, 20000);
});
