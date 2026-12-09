import { BadGatewayException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { PscVerificationStatus } from '../../../common/enums/status.enum';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { AuthService } from '../../auth/services/auth.service';
import { IdentityClientService } from '../../auth/services/identity-client.service';
import { EstateSyncService } from '../../psc-integration/services/estate-sync.service';
import { RegisterPscDto } from '../dto/register-psc.dto';
import { PscCompanyService } from './psc-company.service';
import { QoreIdService } from './qoreid.service';

describe('PscCompanyService - Automatic Verification on Registration', () => {
  let configService: ConfigService;
  let identityClient: IdentityClientService;
  let qoreIdService: QoreIdService;
  let authService: AuthService;
  let estateSyncService: { enqueueCompanySync: jest.Mock; enqueueMemberSync: jest.Mock };
  let mockPrisma: Partial<PrismaService>;
  let service: PscCompanyService;

  const baseDto = (overrides: Partial<RegisterPscDto> = {}): RegisterPscDto => ({
    legalCompanyName: 'Sentinel Guard Services Ltd',
    tradingName: 'Sentinel',
    companyRegistrationNumber: 'RC-8899001',
    nscdcLicenceNumber: 'NSCDC/2026/777',
    businessEmail: 'contact@sentinel.ng',
    businessPhone: '+2348099887766',
    country: 'Nigeria',
    state: 'Lagos',
    city: 'Lekki',
    businessAddress: '12 Admiralty Way, Lekki',
    adminFullName: 'General Tunde Bakare',
    adminJobTitle: 'Managing Director',
    adminEmail: 'tunde@sentinel.ng',
    adminPhone: '+2348011223399',
    adminPassword: 'StrongPassword#2026',
    termsAccepted: true,
    privacyPolicyAccepted: true,
    ...overrides,
  });

  beforeEach(() => {
    configService = new ConfigService({
      NODE_ENV: 'test',
      AUTH_LOCAL_FALLBACK_ENABLED: 'true',
      IDENTITY_SERVICE_URL: 'https://ddsafe-identity-service.onrender.com',
      IDENTITY_JWKS_URI:
        'https://ddsafe-identity-service.onrender.com/v1/.well-known/jwks.json',
      IDENTITY_PRODUCT_AUDIENCE: 'psc',
      JWT_SECRET: crypto.randomBytes(48).toString('hex'),
      QOREID_CLIENT_ID: 'qoreid_test_mock_client_id',
      QOREID_CLIENT_SECRET: 'qoreid_test_mock_client_secret',
    });

    mockPrisma = { isDbConnected: false };
    identityClient = new IdentityClientService(configService);
    jest.spyOn(identityClient, 'createOnboardingRequest').mockResolvedValue({
      requestId: 'psc-user-mock-req',
      state: 'identity_created',
      identityId: `ident-${crypto.randomUUID()}`,
      emailVerification: 'pending',
    });

    estateSyncService = {
      enqueueCompanySync: jest.fn().mockResolvedValue(undefined),
      enqueueMemberSync: jest.fn().mockResolvedValue(undefined),
    };

    authService = new AuthService(
      mockPrisma as PrismaService,
      identityClient,
      configService,
      undefined,
      estateSyncService as unknown as EstateSyncService,
    );

    qoreIdService = new QoreIdService(configService);
    service = new PscCompanyService(
      configService,
      mockPrisma as PrismaService,
      authService,
      qoreIdService,
      estateSyncService as unknown as EstateSyncService,
    );
  });

  it('automatically verifies CAC via QoreID and sets NSCDC licence to PENDING manual review on valid registration', async () => {
    const company = await service.register(baseDto());

    expect(company.verificationStatus).toBe(PscVerificationStatus.VERIFIED);
    expect(company.verificationProvider).toBe('QoreId');
    expect(company.verificationProviderRef).toMatch(/^QORE-CAC-/);
    expect(company.cacVerification?.status).toBe('VERIFIED');
    expect(company.nscdcVerificationStatus).toBe('PENDING');
    expect(company.adminUser).toBeDefined();
    expect((company.adminUser as { email: string }).email).toBe('tunde@sentinel.ng');
    expect(company.identityOnboarding).toBeDefined();
    expect(estateSyncService.enqueueCompanySync).toHaveBeenCalledTimes(1);
    expect(estateSyncService.enqueueCompanySync).toHaveBeenCalledWith(
      expect.objectContaining({
        id: company.id,
        verificationStatus: PscVerificationStatus.VERIFIED,
      }),
    );
  });

  it('marks company REJECTED when QoreID rejects an invalid CAC registration number', async () => {
    const company = await service.register(
      baseDto({
        companyRegistrationNumber: 'RC-INVALID-999',
        businessEmail: 'invalid@sentinel.ng',
        adminEmail: 'invalid-admin@sentinel.ng',
      }),
    );

    expect(company.verificationStatus).toBe(PscVerificationStatus.REJECTED);
    expect(company.cacVerification?.status).toBe('REJECTED');
    expect(company.cacVerification?.rejectionReason).toBeDefined();
    expect(company.nscdcVerificationStatus).toBe('PENDING');
    expect(estateSyncService.enqueueCompanySync).toHaveBeenCalledTimes(1);
  });

  it('keeps PENDING_VERIFICATION on transient QoreID error and allows subsequent retry', async () => {
    const verifySpy = jest
      .spyOn(qoreIdService, 'verifyCac')
      .mockRejectedValueOnce(new BadGatewayException('QoreID gateway timeout'));

    const company = await service.register(
      baseDto({
        companyRegistrationNumber: 'RC-5566778',
        businessEmail: 'retry@sentinel.ng',
        adminEmail: 'retry-admin@sentinel.ng',
      }),
    );

    expect(company.verificationStatus).toBe(
      PscVerificationStatus.PENDING_VERIFICATION,
    );
    expect(company.nscdcVerificationStatus).toBe('PENDING');
    expect(company.adminUser).toBeDefined();
    expect(estateSyncService.enqueueCompanySync).toHaveBeenCalledTimes(1);

    verifySpy.mockRestore();

    const retried = await service.verifyCacWithQoreId(company.id);
    expect(retried.company.verificationStatus).toBe(
      PscVerificationStatus.VERIFIED,
    );
    expect(retried.cacVerification.status).toBe('VERIFIED');
  });

  it('persists VERIFIED status to Prisma when DB is connected and preserves adminUser and identityOnboarding', async () => {
    let persistedCompany: Record<string, any> | null = null;
    let persistedUser: Record<string, any> | null = null;

    const getPersistedCompany = () => persistedCompany;

    const dbPrisma = {
      isDbConnected: true,
      $transaction: jest.fn(async (cb: (tx: any) => Promise<any>) => {
        const tx = {
          pscCompany: {
            create: jest.fn(async ({ data }: { data: Record<string, any> }) => {
              persistedCompany = {
                ...data,
                createdAt: new Date(),
                updatedAt: new Date(),
              };
              return persistedCompany;
            }),
          },
          pscUser: {
            create: jest.fn(async ({ data }: { data: Record<string, any> }) => {
              persistedUser = {
                ...data,
                assignedSiteIds: [],
                createdAt: new Date(),
                updatedAt: new Date(),
              };
              return persistedUser;
            }),
          },
        };
        return cb(tx);
      }),
      pscCompany: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
          return persistedCompany?.id === where.id ? persistedCompany : null;
        }),
        update: jest.fn(
          async ({
            where,
            data,
          }: {
            where: { id: string };
            data: Record<string, any>;
          }) => {
            if (persistedCompany && persistedCompany.id === where.id) {
              persistedCompany = { ...persistedCompany, ...data };
            }
            return persistedCompany;
          },
        ),
      },
      pscUser: {
        findUnique: jest.fn(async ({ where }: { where: { id?: string; email?: string } }) => {
          if (persistedUser && (where.id === persistedUser.id || where.email === persistedUser.email)) {
            return persistedUser;
          }
          return null;
        }),
        update: jest.fn(
          async ({
            where,
            data,
          }: {
            where: { id: string };
            data: Record<string, any>;
          }) => {
            if (persistedUser && persistedUser.id === where.id) {
              persistedUser = { ...persistedUser, ...data };
            }
            return persistedUser;
          },
        ),
      },
      pscPlatformAdmin: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
    } as unknown as PrismaService;

    const dbAuthService = new AuthService(
      dbPrisma,
      identityClient,
      configService,
      undefined,
      estateSyncService as unknown as EstateSyncService,
    );
    const dbQoreIdService = new QoreIdService(configService);
    const dbService = new PscCompanyService(
      configService,
      dbPrisma,
      dbAuthService,
      dbQoreIdService,
      estateSyncService as unknown as EstateSyncService,
    );

    const company = await dbService.register(
      baseDto({
        companyRegistrationNumber: 'RC-7788990',
        businessEmail: 'db@sentinel.ng',
        adminEmail: 'db-admin@sentinel.ng',
      }),
    );

    expect(company.verificationStatus).toBe(PscVerificationStatus.VERIFIED);
    expect(company.cacVerification?.status).toBe('VERIFIED');
    expect(company.nscdcVerificationStatus).toBe('PENDING');
    expect(company.adminUser).toBeDefined();
    expect((company.adminUser as { email: string }).email).toBe(
      'db-admin@sentinel.ng',
    );
    expect(company.identityOnboarding).toEqual(
      expect.objectContaining({ state: 'identity_created' }),
    );
    expect(
      (dbPrisma.pscCompany.update as jest.Mock).mock.calls[0][0].data
        .verificationStatus,
    ).toBe('VERIFIED');
    expect(getPersistedCompany()?.verificationStatus).toBe('VERIFIED');
  });

  it('allows D-Degree Admin to manually approve or reject NSCDC licence after validation', async () => {
    const company = await service.register(
      baseDto({
        companyRegistrationNumber: 'RC-4455667',
        businessEmail: 'nscdc-review@sentinel.ng',
        adminEmail: 'nscdc-review-admin@sentinel.ng',
      }),
    );
    expect(company.nscdcVerificationStatus).toBe('PENDING');

    const approved = await service.reviewNscdcLicence(company.id, 'VERIFIED');
    expect(approved.nscdcVerificationStatus).toBe('VERIFIED');
    expect(approved.verifiedAt).toBeInstanceOf(Date);

    const updated = await service.findById(company.id);
    expect(updated.nscdcVerificationStatus).toBe('VERIFIED');

    const rejected = await service.reviewNscdcLicence(
      company.id,
      'REJECTED',
      'Licence number not found in NSCDC register',
    );
    expect(rejected.nscdcVerificationStatus).toBe('REJECTED');
    expect(rejected.reason).toBe('Licence number not found in NSCDC register');
  });
});
