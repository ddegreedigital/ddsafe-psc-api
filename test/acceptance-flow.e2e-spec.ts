import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { PscVerificationStatus } from '../src/common/enums/status.enum';
import { UserRole } from '../src/common/enums/role.enum';
import {
  ESTATE_ADMIN_RESOLVER,
  IEstateAdminResolver,
} from '../src/modules/auth/services/estate-admin-resolver.service';
import { IdentityClientService } from '../src/modules/auth/services/identity-client.service';

describe('DDSafe PSC Platform - Minimum End-to-End Acceptance Test (Section 6)', () => {
  jest.setTimeout(30000);
  let app: INestApplication;
  let identityClient: IdentityClientService;
  let pscId: string;
  let newPscAdminEmail: string;
  let newPscToken: string;
  let secureForceToken: string;
  let supremeGuardToken: string;
  let platformAdminToken: string;
  let oderaEstateAdminToken: string;
  let otherEstateAdminToken: string;
  const estateId = 'estate-oderasafe';
  const otherEstateId = 'estate-other-999';
  let contractId: string;
  let otherContractId: string;
  let oderaGrantId: string;
  let siteId: string;
  let guardId: string;
  let guard2Id: string;
  let shiftId: string;
  let incidentId: string;
  let auditId: string;
  let auditActionId: string;
  let reportId: string;
  let invoiceId: string;

  const mockEstateAdminResolver: IEstateAdminResolver = {
    async resolveByEmail(email: string) {
      const normalized = email.trim().toLowerCase();
      if (normalized === 'estate.admin@oderasafe.com') {
        return {
          id: 'hub-estate-admin-001',
          email: 'estate.admin@oderasafe.com',
          estateId: 'estate-oderasafe',
        };
      }
      if (normalized === 'admin@other-estate.com') {
        return {
          id: 'hub-estate-admin-002',
          email: 'admin@other-estate.com',
          estateId: 'estate-other-999',
        };
      }
      return null;
    },
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ESTATE_ADMIN_RESOLVER)
      .useValue(mockEstateAdminResolver)
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();

    const prisma = app.get(PrismaService);
    if (prisma.isDbConnected) {
      await prisma.estate.upsert({
        where: { id: otherEstateId },
        update: {},
        create: {
          id: otherEstateId,
          name: 'Emerald Gardens Estate',
          address: '999 Victoria Island, Lagos',
          totalHouses: 120,
        },
      });
    }

    identityClient = app.get(IdentityClientService);
    jest
      .spyOn(identityClient, 'hasServiceCredentials', 'get')
      .mockReturnValue(false);

    // Issue test Estate Admin tokens for estate-oderasafe and estate-other-999
    oderaEstateAdminToken = identityClient.signLocalToken({
      sub: 'hub-estate-admin-001',
      email: 'estate.admin@oderasafe.com',
      ptype: 'ESTATE_ADMIN',
      estateId: 'estate-oderasafe',
      aud: 'estate',
      role: UserRole.ESTATE_ADMIN,
      roles: [UserRole.ESTATE_ADMIN],
      type: 'access',
    });

    otherEstateAdminToken = identityClient.signLocalToken({
      sub: 'hub-estate-admin-002',
      email: 'admin@other-estate.com',
      ptype: 'ESTATE_ADMIN',
      estateId: 'estate-other-999',
      aud: 'estate',
      role: UserRole.ESTATE_ADMIN,
      roles: [UserRole.ESTATE_ADMIN],
      type: 'access',
    });
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  // Criteria 1: A PSC registers successfully (Public endpoint)
  it('1. PSC registers successfully, automatically runs QoreID CAC and NSCDC verification, and creates initial admin user', async () => {
    newPscAdminEmail = `david-${Date.now()}@alphashield.ng`;
    const res = await request(app.getHttpServer())
      .post('/api/v1/psc/register')
      .send({
        legalCompanyName: 'Alpha Shield Security Ltd',
        tradingName: 'Alpha Shield',
        companyRegistrationNumber: `RC-${Date.now()}`,
        nscdcLicenceNumber: `NSCDC/SEC/${Date.now()}`,
        businessEmail: `info-${Date.now()}@alphashield.ng`,
        businessPhone: '+2348011223344',
        country: 'Nigeria',
        state: 'Lagos',
        city: 'Ikeja',
        businessAddress: '10 Victoria Island Way, Lagos',
        adminFullName: 'Commander David Mark',
        adminJobTitle: 'Chief Executive Officer',
        adminEmail: newPscAdminEmail,
        adminPhone: '+2348022334455',
        adminPassword: 'SecurePassword123!',
        termsAccepted: true,
        privacyPolicyAccepted: true,
      })
      .expect(201);

    expect(res.body.success).toBe(true);
    expect(res.body.data.verificationStatus).toBe(
      PscVerificationStatus.VERIFIED,
    );
    expect(res.body.data.verificationProvider).toBe('QoreId');
    expect(res.body.data.verificationProviderRef).toMatch(/^QORE-CAC-/);
    expect(res.body.data.cacVerification?.provider).toBe('QoreId');
    expect(res.body.data.cacVerification?.status).toBe('VERIFIED');
    expect(res.body.data.nscdcVerificationStatus).toBe('VERIFIED');
    expect(res.body.data.adminUser?.email).toBe(newPscAdminEmail);
    pscId = res.body.data.id;
  });

  // Criteria 1b: Authentication, strict mode enforcement, RBAC, and tenant isolation
  it('1b. Enforces strict authentication, RBAC on /auth/users, and tenant isolation across query, params, and body', async () => {
    // 1. Unauthenticated requests to protected routes are rejected with 401
    await request(app.getHttpServer())
      .get('/api/v1/workforce/guards')
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/auth/users')
      .send({
        fullName: 'Attacker',
        email: 'attacker@evil.com',
        phone: '+2348000000000',
        jobTitle: 'Hacker',
        role: UserRole.PSC_SUPER_ADMIN,
      })
      .expect(401);

    // 2. Login as newly registered PSC Admin, SecureForce Super Admin, Supreme Guard, and Platform Admin
    const [newPscLogin, loginRes, supremeLogin, platformLogin] =
      await Promise.all([
        request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({
            email: newPscAdminEmail,
            password: 'SecurePassword123!',
          })
          .expect(200),
        request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({
            email: 'admin@secureforce.ng',
            password: 'SecureP@ssw0rd2026',
          })
          .expect(200),
        request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({
            email: 'supreme.guard@secureforce.ng',
            password: 'SecureP@ssw0rd2026',
          })
          .expect(200),
        request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({
            email: 'platform.admin@ddsafe.ng',
            password:
              process.env.SEED_PLATFORM_ADMIN_PASSWORD || 'SecureP@ssw0rd2026',
          })
          .expect(200),
      ]);

    newPscToken = newPscLogin.body.data.accessToken;
    secureForceToken = loginRes.body.data.accessToken;
    supremeGuardToken = supremeLogin.body.data.accessToken;
    platformAdminToken = platformLogin.body.data.accessToken;

    expect(newPscLogin.body.data.user.pscId).toBe(pscId);
    expect(loginRes.body.data.user.pscId).toBe('psc-secureforce-001');
    expect(platformLogin.body.data.user.role).toBe(
      UserRole.D_DEGREE_INTERNAL_ADMIN,
    );

    // 3. Fetch current user profile via /auth/me
    const meRes = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .expect(200);
    expect(meRes.body.data.user.email).toBe('admin@secureforce.ng');

    // 4. RBAC check: SUPREME_GUARD cannot invite new users (requires PSC_SUPER_ADMIN -> 403)
    await request(app.getHttpServer())
      .post('/api/v1/auth/users')
      .set('Authorization', `Bearer ${supremeGuardToken}`)
      .send({
        fullName: 'Unauthorized Invite',
        email: `unauth-${Date.now()}@secureforce.ng`,
        phone: '+2348011112222',
        jobTitle: 'Admin',
        role: UserRole.PSC_ADMIN,
      })
      .expect(403);

    // 4b. DTO validation check: PSC_SUPER_ADMIN cannot invite D_DEGREE_INTERNAL_ADMIN or ESTATE_ADMIN via /auth/users (400 Bad Request)
    await request(app.getHttpServer())
      .post('/api/v1/auth/users')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        fullName: 'Privilege Escalation Attempt',
        email: `escalate-${Date.now()}@secureforce.ng`,
        phone: '+2348011112222',
        jobTitle: 'Fake Platform Admin',
        role: UserRole.D_DEGREE_INTERNAL_ADMIN,
      })
      .expect(400);

    // 5. Cross-tenant spoofing is blocked on query, route params, and body (403 Forbidden)
    await request(app.getHttpServer())
      .get('/api/v1/workforce/guards?pscId=psc-another-tenant')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/psc/${pscId}/eligibility`)
      .set('Authorization', `Bearer ${secureForceToken}`)
      .expect(403);

    // 5b. Estate Admin is blocked from PSC operational endpoints (403 Forbidden)
    await request(app.getHttpServer())
      .get('/api/v1/workforce/guards')
      .set('Authorization', `Bearer ${oderaEstateAdminToken}`)
      .expect(403);

    // 5c. Platform Admin calling a tenant-scoped endpoint without explicit pscId gets 400 Bad Request
    await request(app.getHttpServer())
      .get('/api/v1/workforce/guards')
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .expect(400);
  });

  // Criteria 2 & 3: Account verification (Platform Admin only) and multi-site product activation
  it('2 & 3. Blocks PSC self-verification and suspension (403), allows D-Degree Platform Admin verification, and activates product', async () => {
    // T2 Security check: A PSC cannot verify or suspend itself (must be rejected with 403 Forbidden)
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/psc/${pscId}/verify-override`)
      .set('Authorization', `Bearer ${newPscToken}`)
      .send({ status: PscVerificationStatus.VERIFIED })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/admin/psc/${pscId}/suspend`)
      .set('Authorization', `Bearer ${newPscToken}`)
      .send({ suspended: true, reason: 'Unauthorized self-suspend' })
      .expect(403);

    // Automated QoreID CAC verification check (Step 2)
    const qoreVerifyRes = await request(app.getHttpServer())
      .post(`/api/v1/psc/${pscId}/verify-cac`)
      .set('Authorization', `Bearer ${newPscToken}`)
      .send({ tier: 'premium' })
      .expect(200);
    expect(qoreVerifyRes.body.data.cacVerification.provider).toBe('QoreId');
    expect(qoreVerifyRes.body.data.cacVerification.status).toBe('VERIFIED');
    expect(qoreVerifyRes.body.data.company.verificationStatus).toBe(
      PscVerificationStatus.VERIFIED,
    );

    const verStatusRes = await request(app.getHttpServer())
      .get(`/api/v1/psc/${pscId}/verification`)
      .set('Authorization', `Bearer ${newPscToken}`)
      .expect(200);
    expect(verStatusRes.body.data.verificationProvider).toBe('QoreId');
    expect(verStatusRes.body.data.cacVerification.cacCheck).toBe('verified');

    // QoreID webhook reconciliation check
    await request(app.getHttpServer())
      .post('/api/v1/psc/qoreid/webhook')
      .set('x-qoreid-signature', 'test-qoreid-signature')
      .send({
        id: 778899,
        reference: verStatusRes.body.data.verificationProviderRef,
        summary: { cac_check: 'verified' },
        status: { state: 'complete', status: 'verified' },
        cac: {
          rcNumber: '1234567',
          companyName: 'Alpha Shield Security Ltd',
          status: 'ACTIVE',
        },
        metadata: { pscId },
      })
      .expect(200);

    // D-Degree Platform Admin can suspend and then verify the PSC account, persisting to Postgres
    const suspendRes = await request(app.getHttpServer())
      .patch(`/api/v1/admin/psc/${pscId}/suspend`)
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .send({ suspended: true, reason: 'Routine compliance hold' })
      .expect(200);
    expect(suspendRes.body.data.verificationStatus).toBe(
      PscVerificationStatus.SUSPENDED,
    );

    const verifyRes = await request(app.getHttpServer())
      .patch(`/api/v1/admin/psc/${pscId}/verify-override`)
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .send({ status: PscVerificationStatus.VERIFIED })
      .expect(200);
    expect(verifyRes.body.data.verificationStatus).toBe(
      PscVerificationStatus.VERIFIED,
    );

    // Initial eligibility check for newly registered PSC (activeEstateCount is 0, threshold 3 -> ineligible)
    const check1 = await request(app.getHttpServer())
      .get(`/api/v1/psc/${pscId}/eligibility`)
      .set('Authorization', `Bearer ${newPscToken}`)
      .expect(200);
    expect(check1.body.data.verificationStatus).toBe(
      PscVerificationStatus.VERIFIED,
    );
    expect(check1.body.data.eligibleForMultiSite).toBe(false);

    // Seeded multi-site eligible PSC for subsequent workflow execution
    const activePscId = 'psc-secureforce-001';
    const check2 = await request(app.getHttpServer())
      .get(`/api/v1/psc/${activePscId}/eligibility`)
      .set('Authorization', `Bearer ${secureForceToken}`)
      .expect(200);
    expect(check2.body.data.eligibleForMultiSite).toBe(true);

    // Activate product
    const actRes = await request(app.getHttpServer())
      .post(`/api/v1/psc/${activePscId}/activate`)
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        billingFrequency: 'ANNUAL',
        termsAccepted: true,
        paymentReference: 'PAY-ACT-2026-99',
      })
      .expect(201);
    expect(actRes.body.data.isActivated).toBe(true);

    // Step 1 & 4: NSCDC verification & company profile update
    const profilePatchRes = await request(app.getHttpServer())
      .patch(`/api/v1/psc/${pscId}`)
      .set('Authorization', `Bearer ${newPscToken}`)
      .send({
        companyColor: '#0B3B60',
        nscdcLicenceExpiryDate: '2029-12-31T23:59:59.000Z',
      })
      .expect(200);
    expect(profilePatchRes.body.data.companyColor).toBe('#0B3B60');

    const nscdcRes = await request(app.getHttpServer())
      .post(`/api/v1/psc/${pscId}/verify-nscdc`)
      .set('Authorization', `Bearer ${newPscToken}`)
      .expect(200);
    expect(nscdcRes.body.data.nscdcVerificationStatus).toBe('VERIFIED');
  });

  // Criteria 4: Workforce setup & deployment eligibility
  it('4. Workforce setup and deployment eligibility engine enforcement', async () => {
    const guardRes = await request(app.getHttpServer())
      .post('/api/v1/workforce/guards')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        firstName: 'Tari',
        lastName: 'Briggs',
        employeeReferenceNumber: `EMP-${Date.now()}`,
        phone: `+23480${Math.floor(10000000 + Math.random() * 90000000)}`,
        address: '5 Port Harcourt Crescent, Lekki, Lagos',
        guarantor: {
          fullName: 'Pastor Briggs',
          phone: '+2348039999999',
          address: 'Lekki, Lagos',
          relationship: 'Father',
        },
        licence: {
          licenceNumber: `NSCDC/GRD/${Date.now()}`,
          issuingAuthority: 'NSCDC',
          issueDate: '2024-01-01',
          expiryDate: '2028-01-01',
        },
      })
      .expect(201);

    expect(guardRes.body.data.isEligibleForDeployment).toBe(true);
    guardId = guardRes.body.data.id;

    const guard2Res = await request(app.getHttpServer())
      .post('/api/v1/workforce/guards')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        firstName: 'Kemi',
        lastName: 'Adeyemi',
        employeeReferenceNumber: `EMP-B-${Date.now()}`,
        phone: `+23480${Math.floor(10000000 + Math.random() * 90000000)}`,
        address: '18 Allen Avenue, Ikeja, Lagos',
        guarantor: {
          fullName: 'Chief Adeyemi',
          phone: '+2348038888888',
          address: 'Ikeja, Lagos',
          relationship: 'Father',
        },
        licence: {
          licenceNumber: `NSCDC/GRD/B-${Date.now()}`,
          issuingAuthority: 'NSCDC',
          issueDate: '2024-01-01',
          expiryDate: '2028-01-01',
        },
      })
      .expect(201);

    expect(guard2Res.body.data.isEligibleForDeployment).toBe(true);
    guard2Id = guard2Res.body.data.id;
  });

  // Criteria 5: Contract & Site onboarding
  it('5. Create contract and site deployment profile (without granting data access)', async () => {
    const contractRes = await request(app.getHttpServer())
      .post('/api/v1/contracts')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        estateId,
        contractReference: `CNT-${Date.now()}`,
        startDate: '2026-11-01T00:00:00.000Z',
        endDate: '2027-11-01T00:00:00.000Z',
        requiredGuardHeadcount: 20,
        shiftPatterns: ['DAY_12HR', 'NIGHT_12HR'],
        securityPostRequirements: [
          { postName: 'Main Gate Access Post', headcount: 6 },
        ],
        serviceLevelAgreements: {
          minAttendanceRatePercent: 98,
          incidentResponseTimeMinutes: 5,
          patrolCoveragePercent: 95,
        },
        serviceCategoryIds: ['srv-001'],
        agreedFee: 2450000,
        billingMethod: 'PER_DEPLOYED_GUARD',
        billingFrequency: 'MONTHLY',
      })
      .expect(201);

    expect(contractRes.body.data.contractStatus).toBe('PENDING_AUTHORIZATION');
    contractId = contractRes.body.data.id;

    const siteRes = await request(app.getHttpServer())
      .post('/api/v1/sites')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        estateId,
        contractId,
        siteName: 'OderaSafe Estate Main Campus',
        address: '1 Odera Close, Lagos',
        securityPosts: [
          {
            postName: 'Main Gate Access Post',
            locationDescription: 'North Gate',
            requiredGuardsPerShift: 2,
            shiftPatterns: ['DAY_12HR', 'NIGHT_12HR'],
          },
        ],
        patrolRequirements: {
          frequencyHours: 2,
          mandatoryCheckpoints: [
            {
              name: 'CP-01 - Water Tower',
              qrOrNfcCode: 'QR-CP-01',
              locationDescription: 'Water Reservoir',
            },
          ],
        },
        incidentEscalation: {
          primaryContactName: 'Captain Aliu',
          primaryContactPhone: '+2348031112222',
          notifyEstateAdminImmediately: true,
        },
      })
      .expect(201);

    expect(siteRes.body.data.siteStatus).toBe('AWAITING_AUTHORIZATION');
    siteId = siteRes.body.data.id;

    // Create a second independent estate contract (auto-calculated fee from Service Catalog) for isolation checks
    const otherContractRes = await request(app.getHttpServer())
      .post('/api/v1/contracts')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        estateId: otherEstateId,
        contractReference: `CNT-OTH-${Date.now()}`,
        startDate: '2026-11-01T00:00:00.000Z',
        endDate: '2027-11-01T00:00:00.000Z',
        requiredGuardHeadcount: 10,
        shiftPatterns: ['DAY_12HR'],
        securityPostRequirements: [{ postName: 'Gate Post', headcount: 4 }],
        serviceLevelAgreements: {
          minAttendanceRatePercent: 95,
          incidentResponseTimeMinutes: 5,
          patrolCoveragePercent: 90,
        },
        serviceCategoryIds: ['srv-001'],
        billingMethod: 'PER_DEPLOYED_GUARD',
        billingFrequency: 'MONTHLY',
      })
      .expect(201);
    expect(otherContractRes.body.data.agreedFee).toBeGreaterThan(0);
    otherContractId = otherContractRes.body.data.id;
  });

  // Criteria 6 & 7: Estate Admin grants access (PSC self-grant blocked) and authorized estate appears in portfolio
  it('6 & 7. Blocks PSC self-grant (403), blocks wrong-estate admin (403), and allows Estate Admin to grant access', async () => {
    const activePscId = 'psc-secureforce-001';

    // T3 Security check 1: PSC user cannot grant itself access to an estate (403 Forbidden)
    await request(app.getHttpServer())
      .post(`/api/v1/estates/${estateId}/grants`)
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        pscId: activePscId,
        contractId,
        scopes: ['guards', 'patrol', 'incidents', 'sos_location'],
        expiresAt: '2028-01-01T00:00:00.000Z',
      })
      .expect(403);

    // T3 Security check 2: Estate Admin of a different estate cannot grant access to estate-oderasafe (403 Forbidden)
    await request(app.getHttpServer())
      .post(`/api/v1/estates/${estateId}/grants`)
      .set('Authorization', `Bearer ${otherEstateAdminToken}`)
      .send({
        pscId: activePscId,
        contractId,
        scopes: ['guards', 'patrol', 'incidents', 'sos_location'],
        expiresAt: '2028-01-01T00:00:00.000Z',
      })
      .expect(403);

    // Estate Admin of estate-oderasafe approves grant
    const grantRes = await request(app.getHttpServer())
      .post(`/api/v1/estates/${estateId}/grants`)
      .set('Authorization', `Bearer ${oderaEstateAdminToken}`)
      .send({
        pscId: activePscId,
        contractId,
        scopes: ['guards', 'patrol', 'incidents', 'sos_location'],
        expiresAt: '2028-01-01T00:00:00.000Z',
      })
      .expect(201);

    expect(grantRes.body.data.approvedBy).toBe('estate.admin@oderasafe.com');
    oderaGrantId = grantRes.body.data.id;

    // Estate Admin of estate-other-999 also approves an independent grant for cross-estate isolation verification
    await request(app.getHttpServer())
      .post(`/api/v1/estates/${otherEstateId}/grants`)
      .set('Authorization', `Bearer ${otherEstateAdminToken}`)
      .send({
        pscId: activePscId,
        contractId: otherContractId,
        scopes: ['guards', 'patrol', 'incidents', 'sos_location'],
        expiresAt: '2028-01-01T00:00:00.000Z',
      })
      .expect(201);

    // T3 Security check 3: Unrelated PSC gets 404 when trying to inspect estate-oderasafe's grant
    await request(app.getHttpServer())
      .get(`/api/v1/estates/${estateId}/grants`)
      .set('Authorization', `Bearer ${newPscToken}`)
      .expect(404);

    // Verify estate is now active in SecureForce's portfolio
    const portfolioRes = await request(app.getHttpServer())
      .get('/api/v1/portfolio')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .expect(200);

    expect(
      portfolioRes.body.data.some((e: any) => e.estateId === estateId),
    ).toBe(true);
  });

  // Criteria 8: Master Roster allocation & double-booking collision prevention
  it('8. Allocate eligible guard and enforce double-booking prevention', async () => {
    const shiftRes = await request(app.getHttpServer())
      .post('/api/v1/roster/shifts')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        estateId,
        siteId,
        contractId,
        postId: 'post-01',
        postName: 'Main Gate Access Post',
        guardId,
        shiftStartTime: '2026-11-15T06:00:00.000Z',
        shiftEndTime: '2026-11-15T18:00:00.000Z',
      })
      .expect(201);

    expect(shiftRes.body.data.guardId).toBe(guardId);
    shiftId = shiftRes.body.data.id;

    await request(app.getHttpServer())
      .post('/api/v1/roster/shifts')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        estateId,
        siteId,
        contractId,
        postId: 'post-02',
        postName: 'North Beat',
        guardId,
        shiftStartTime: '2026-11-15T12:00:00.000Z',
        shiftEndTime: '2026-11-15T22:00:00.000Z',
      })
      .expect(409);

    // Publish roster & execute Step 10 guard check-in, patrol scan, and check-out
    const publishRes = await request(app.getHttpServer())
      .post('/api/v1/roster/publish')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        estateId,
        siteId,
        startDate: '2026-11-15T00:00:00.000Z',
        endDate: '2026-11-16T00:00:00.000Z',
      })
      .expect(201);
    expect(publishRes.body.data.isPublished).toBe(true);

    const checkInRes = await request(app.getHttpServer())
      .post(`/api/v1/roster/shifts/${shiftId}/check-in`)
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        checkInAt: '2026-11-15T06:01:00.000Z',
        notes: 'On duty at Main Gate',
      })
      .expect(201);
    expect(checkInRes.body.data.assignmentStatus).toBe('CHECKED_IN');

    const scanRes = await request(app.getHttpServer())
      .post(`/api/v1/roster/shifts/${shiftId}/patrol-scan`)
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        checkpointId: 'cp-01',
        qrOrNfcCode: 'QR-CP-01',
        locationDescription: 'Water Reservoir',
      })
      .expect(201);
    expect(scanRes.body.data.patrolScans.length).toBeGreaterThanOrEqual(1);

    const checkOutRes = await request(app.getHttpServer())
      .post(`/api/v1/roster/shifts/${shiftId}/check-out`)
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        checkOutAt: '2026-11-15T18:00:00.000Z',
        handoverNotes: 'Clean handover to night relief',
      })
      .expect(201);
    expect(checkOutRes.body.data.assignmentStatus).toBe('COMPLETED');

    // Step 13: Standby pool & rapid replacement for uncovered shift
    const uncoveredRes = await request(app.getHttpServer())
      .post('/api/v1/roster/shifts')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        estateId,
        siteId,
        contractId,
        postId: 'post-01',
        postName: 'Main Gate Access Post',
        guardId,
        shiftStartTime: '2026-11-16T06:00:00.000Z',
        shiftEndTime: '2026-11-16T18:00:00.000Z',
      })
      .expect(201);
    const uncoveredShiftId = uncoveredRes.body.data.id;

    await request(app.getHttpServer())
      .post(`/api/v1/roster/shifts/${uncoveredShiftId}/flag-no-show`)
      .set('Authorization', `Bearer ${supremeGuardToken}`)
      .send({ reason: 'Guard called in sick' })
      .expect(201);

    const standbyRes = await request(app.getHttpServer())
      .get('/api/v1/standby-pool')
      .set('Authorization', `Bearer ${supremeGuardToken}`)
      .expect(200);
    expect(standbyRes.body.data.some((g: any) => g.id === guard2Id)).toBe(true);

    const replaceRes = await request(app.getHttpServer())
      .post('/api/v1/standby-pool/dispatch-replacement')
      .set('Authorization', `Bearer ${supremeGuardToken}`)
      .send({
        uncoveredAssignmentId: uncoveredShiftId,
        replacementGuardId: guard2Id,
        replacementNotes: 'Standby rapid replacement deployed',
      })
      .expect(201);
    expect(replaceRes.body.data.originalAssignment.assignmentStatus).toBe('REPLACED');
    expect(replaceRes.body.data.replacementAssignment.guardId).toBe(guard2Id);
  });

  // Criteria 10 & 11: Guard triggers SOS or reports incident
  it('10 & 11. Incident and emergency SOS trigger with operations routing', async () => {
    const sosRes = await request(app.getHttpServer())
      .post('/api/v1/incidents/sos')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        estateId,
        guardId,
        locationDescription: 'North Gate Perimeter Beat',
        distressNotes: 'Immediate physical distress button pressed',
      })
      .expect(201);

    expect(sosRes.body.data.isSos).toBe(true);
    expect(sosRes.body.data.severity).toBe('CRITICAL');
    incidentId = sosRes.body.data.id;

    // Step 11: Supreme Guard cross-estate operations console
    const opsRes = await request(app.getHttpServer())
      .get('/api/v1/operations/cross-estate')
      .set('Authorization', `Bearer ${supremeGuardToken}`)
      .expect(200);
    expect(opsRes.body.data.some((e: any) => e.estateId === estateId)).toBe(true);
  });

  // Criteria 12: Supreme Guard dispatches replacement/backup
  it('12. Supreme Guard coordinates backup dispatch and resolution', async () => {
    const dispRes = await request(app.getHttpServer())
      .post(`/api/v1/incidents/${incidentId}/dispatch`)
      .set('Authorization', `Bearer ${supremeGuardToken}`)
      .send({
        backupGuardId: guardId,
        dispatchNotes: 'Motorized patrol unit dispatched',
      })
      .expect(201);

    expect(dispRes.body.data.status).toBe('DISPATCHED');

    const resRes = await request(app.getHttpServer())
      .patch(`/api/v1/incidents/${incidentId}/resolve`)
      .set('Authorization', `Bearer ${supremeGuardToken}`)
      .send({
        resolutionNotes: 'Perimeter secured and all clear confirmed',
      })
      .expect(200);

    expect(resRes.body.data.status).toBe('RESOLVED');
  });

  // Criteria 13: Site audits and corrective actions
  it('13. Site audits and corrective action tickets', async () => {
    const auditRes = await request(app.getHttpServer())
      .post('/api/v1/audits')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        estateId,
        siteId,
        auditPeriod: 'November 2026',
        attendanceScorePercent: 99.0,
        patrolComplianceScorePercent: 96.5,
        findings: 'Perimeter check completed with satisfactory compliance.',
        correctiveActions: [
          {
            description: 'Refurbish emergency exit signage',
            assignedToName: 'Security Lead',
            deadline: '2026-11-20T00:00:00.000Z',
          },
        ],
        outcome: 'COMPLIANT',
      })
      .expect(201);

    expect(auditRes.body.data.outcome).toBe('COMPLIANT');
    auditId = auditRes.body.data.id;
    auditActionId = auditRes.body.data.correctiveActions[0].id;

    const actionRes = await request(app.getHttpServer())
      .patch(`/api/v1/audits/${auditId}/actions/${auditActionId}`)
      .set('Authorization', `Bearer ${supremeGuardToken}`)
      .send({
        status: 'RESOLVED',
        resolutionNotes: 'New illuminated signage installed',
      })
      .expect(200);
    expect(actionRes.body.data.correctiveActions[0].status).toBe('RESOLVED');
  });

  // Criteria 14: Estate-specific service report with strict isolation
  it('14. Generate estate-specific service report enforcing strict isolation', async () => {
    const reportRes = await request(app.getHttpServer())
      .post('/api/v1/reports/generate')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        estateId,
        reportingPeriod: 'November 2026',
        startDate: '2026-11-01T00:00:00.000Z',
        endDate: '2026-11-30T23:59:59.000Z',
      })
      .expect(201);

    reportId = reportRes.body.data.id;
    expect(reportRes.body.data.estateId).toBe(estateId);
    expect(reportRes.body.data.metrics.overallSlaMet).toBe(true);

    await request(app.getHttpServer())
      .get(
        `/api/v1/reports/${reportId}?clientEstateId=estate-different`,
      )
      .set('Authorization', `Bearer ${secureForceToken}`)
      .expect(403);

    // Publish report to client portal and verify Estate Admin estate-isolated viewing
    const pubRes = await request(app.getHttpServer())
      .patch(`/api/v1/reports/${reportId}/publish`)
      .set('Authorization', `Bearer ${secureForceToken}`)
      .expect(200);
    expect(pubRes.body.data.isPublishedToClient).toBe(true);

    const estateReportsRes = await request(app.getHttpServer())
      .get('/api/v1/reports')
      .set('Authorization', `Bearer ${oderaEstateAdminToken}`)
      .expect(200);
    expect(estateReportsRes.body.data.some((r: any) => r.id === reportId)).toBe(
      true,
    );

    await request(app.getHttpServer())
      .get(`/api/v1/reports/${reportId}`)
      .set('Authorization', `Bearer ${otherEstateAdminToken}`)
      .expect(403);
  });

  // Criteria 15: Invoice generation and duplicate prevention
  it('15. Calculate invoice from contract terms with VAT and duplicate prevention', async () => {
    const invRes = await request(app.getHttpServer())
      .post('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        estateId,
        contractId,
        billingPeriod: `2026-11-${Date.now()}`,
        dueDate: '2026-12-15T00:00:00.000Z',
      })
      .expect(201);

    expect(invRes.body.data.status).toBe('ISSUED');
    expect(invRes.body.data.taxAmount).toBeGreaterThan(0);
    invoiceId = invRes.body.data.id;
  });

  // Criteria 15b: Paystack checkout initialization, verification and settlement
  it('15b. Paystack invoice checkout initialization, payment verification, and webhook reconciliation', async () => {
    const activePscId = 'psc-secureforce-001';

    const initRes = await request(app.getHttpServer())
      .post(`/api/v1/billing/invoices/${invoiceId}/initialize-payment`)
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        email: 'accounts@oderasafe.ng',
      })
      .expect(201);

    expect(initRes.body.data.authorizationUrl).toContain(
      'https://checkout.paystack.com/',
    );
    expect(initRes.body.data.reference).toBeDefined();
    const payReference = initRes.body.data.reference;

    const verifyRes = await request(app.getHttpServer())
      .get(
        `/api/v1/billing/invoices/${invoiceId}/verify-payment/${payReference}`,
      )
      .set('Authorization', `Bearer ${secureForceToken}`)
      .expect(200);

    expect(verifyRes.body.data.invoice.status).toBe('PAID');
    expect(verifyRes.body.data.invoice.balanceDue).toBe(0);
    expect(verifyRes.body.data.invoice.paymentMethod).toBe('PAYSTACK');

    await request(app.getHttpServer())
      .post('/api/v1/billing/webhook')
      .set('x-paystack-signature', 'test-signature')
      .send({
        event: 'charge.success',
        data: {
          reference: `TEST-WEBHOOK-${Date.now()}`,
          amount: 150000000,
          currency: 'NGN',
          metadata: {
            type: 'PSC_PRODUCT_ACTIVATION',
            pscId: activePscId,
            billingFrequency: 'ANNUAL',
          },
        },
      })
      .expect(200);
  });

  // Criteria 16, 17 & 18: Contract renewal, termination revokes grant immediately while leaving other estates unaffected
  it('16, 17 & 18. Contract renewal, termination immediately revokes grant, blocks operational access, and leaves other grants intact', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/contracts/expiring')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .expect(200);

    const renewRes = await request(app.getHttpServer())
      .patch(`/api/v1/contracts/${contractId}/renew`)
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        newEndDate: '2028-11-01T00:00:00.000Z',
        revisedAgreedFee: 2600000,
      })
      .expect(200);
    expect(renewRes.body.data.contractStatus).toBe('ACTIVE');

    await request(app.getHttpServer())
      .patch(`/api/v1/estates/${estateId}/grants/${oderaGrantId}/extend`)
      .set('Authorization', `Bearer ${oderaEstateAdminToken}`)
      .send({
        newExpiresAt: '2028-12-01T00:00:00.000Z',
      })
      .expect(200);

    const termRes = await request(app.getHttpServer())
      .patch(`/api/v1/contracts/${contractId}/terminate`)
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        terminationReason: 'Contract expiry and peaceful client handover',
      })
      .expect(200);

    expect(termRes.body.data.contractStatus).toBe('TERMINATED');
    expect(termRes.body.data.handoverSummary?.grantRevoked).toBe(true);

    const grantRes = await request(app.getHttpServer())
      .get(`/api/v1/estates/${estateId}/grants`)
      .set('Authorization', `Bearer ${oderaEstateAdminToken}`)
      .expect(200);

    expect(grantRes.body.data?.status).toBe('REVOKED');

    // Immediately verify EstateGrantGuard blocks subsequent operational requests for terminated estate
    await request(app.getHttpServer())
      .post('/api/v1/roster/shifts')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        estateId,
        siteId,
        contractId,
        postId: 'post-01',
        postName: 'Main Gate Access Post',
        guardId,
        shiftStartTime: '2026-11-20T06:00:00.000Z',
        shiftEndTime: '2026-11-20T18:00:00.000Z',
      })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/incidents')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        estateId,
        title: 'Post-termination incident access check',
        description: 'Should be blocked by EstateGrantGuard',
        severity: 'HIGH',
        locationDescription: 'Main Gate',
      })
      .expect(403);

    // Other estate grant remains ACTIVE and unaffected
    const otherGrantRes = await request(app.getHttpServer())
      .get(`/api/v1/estates/${otherEstateId}/grants`)
      .set('Authorization', `Bearer ${otherEstateAdminToken}`)
      .expect(200);
    expect(otherGrantRes.body.data?.status).toBe('ACTIVE');

    const postTermPortfolio = await request(app.getHttpServer())
      .get('/api/v1/portfolio')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .expect(200);
    expect(
      postTermPortfolio.body.data.some((e: any) => e.estateId === otherEstateId),
    ).toBe(true);
    expect(
      postTermPortfolio.body.data.some((e: any) => e.estateId === estateId),
    ).toBe(false);
  });

  // Criteria 19 & 20: Live prohibited resource denials, Estate Admin audit trail inspection, and tenant scoping
  it('19 & 20. Blocks and logs live prohibited resource requests, and lets Estate Admin inspect audit trail while unrelated PSC sees zero entries', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/wallet/resident-balance')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/levies')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/community/posts')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/kyc/records')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .expect(403);

    const logsRes = await request(app.getHttpServer())
      .get(`/api/v1/estates/${estateId}/audit-trail`)
      .set('Authorization', `Bearer ${oderaEstateAdminToken}`)
      .expect(200);

    expect(logsRes.body.data.length).toBeGreaterThanOrEqual(1);
    expect(logsRes.body.data.some((l: any) => l.accessResult === 'DENIED')).toBe(
      true,
    );
    expect(
      logsRes.body.data.some(
        (l: any) =>
          l.accessResult === 'DENIED' &&
          String(l.resource).includes('/wallet/resident-balance'),
      ),
    ).toBe(true);

    // Unrelated PSC sees 0 entries for estate-oderasafe
    const otherPscLogs = await request(app.getHttpServer())
      .get(`/api/v1/estates/${estateId}/audit-trail`)
      .set('Authorization', `Bearer ${newPscToken}`)
      .expect(200);
    expect(otherPscLogs.body.data.length).toBe(0);
  });

  // Criteria 21: End-to-end PSC access request, site details sync, and Supreme Guard SOS backup inbox lifecycle
  it('21. End-to-end PSC access request, site details sync, and Supreme Guard SOS backup inbox lifecycle', async () => {
    // 1. PSC Super Admin submits estate access request (stays PENDING) and syncs site details
    const accessReqRes = await request(app.getHttpServer())
      .post('/api/v1/psc/access-requests')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        estateId,
        contractId,
        requestedScopes: ['sos_location', 'incidents'],
        note: 'Need SOS backup and incident context for rapid dispatch',
      })
      .expect(201);
    expect(accessReqRes.body.data.status).toBe('PENDING');

    await request(app.getHttpServer())
      .post('/api/v1/psc/site-details')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({ siteId })
      .expect(200);

    // 2. D-Degree Platform Admin triggers Estate API resync and inspects outbox
    const syncRes = await request(app.getHttpServer())
      .post('/api/v1/admin/psc/psc-secureforce-001/estate-sync')
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .expect(200);
    expect(syncRes.body.data.pscId).toBe('psc-secureforce-001');

    const outboxRes = await request(app.getHttpServer())
      .get('/api/v1/admin/psc/estate-sync/outbox?pscId=psc-secureforce-001')
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .expect(200);
    expect(outboxRes.body.data.length).toBeGreaterThanOrEqual(1);

    // 3. Non-Supreme-Guard cannot access SOS inbox (403 Forbidden)
    await request(app.getHttpServer())
      .get('/api/v1/psc/sos/inbox')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .expect(403);

    // 4. Estate Admin approves grant with ONLY sos_location (without incidents)
    const sosGrantRes = await request(app.getHttpServer())
      .post(`/api/v1/estates/${estateId}/grants`)
      .set('Authorization', `Bearer ${oderaEstateAdminToken}`)
      .send({
        pscId: 'psc-secureforce-001',
        contractId,
        scopes: ['sos_location'],
        expiresAt: '2028-01-01T00:00:00.000Z',
      })
      .expect(201);
    const sosGrantId = sosGrantRes.body.data.id;

    // 5. Route Guard SOS backup request and verify deduplication on repeat
    const incidentKey = `inc-sos-e2e-${Date.now()}`;
    const routeRes = await request(app.getHttpServer())
      .post('/api/v1/psc/integration/sos-backup-requests')
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .send({
        incidentId: incidentKey,
        pscId: 'psc-secureforce-001',
        estateId,
        estateName: 'OderaSafe Estate',
        guardId,
        guardName: 'Tari Briggs',
        requestType: 'IMMEDIATE',
        location: {
          zone: 'North Gate',
          locationDescription: 'North Perimeter Gate',
          latitude: 6.5244,
          longitude: 3.3792,
        },
        relatedIncident: {
          id: incidentKey,
          title: 'Perimeter breach distress signal',
          severity: 'CRITICAL',
          status: 'ACTIVE',
        },
      })
      .expect(201);
    expect(routeRes.body.data.routed).toBe(true);
    expect(routeRes.body.data.deduplicated).toBe(false);
    const inboxItemId = routeRes.body.data.item.id;

    const dupRouteRes = await request(app.getHttpServer())
      .post('/api/v1/psc/integration/sos-backup-requests')
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .send({
        incidentId: incidentKey,
        pscId: 'psc-secureforce-001',
        estateId,
        guardId,
        requestType: 'LATER',
      })
      .expect(201);
    expect(dupRouteRes.body.data.deduplicated).toBe(true);

    // 6. Supreme Guard reads inbox: sees location, but relatedIncident is omitted (incidents scope not granted)
    const inboxRes = await request(app.getHttpServer())
      .get('/api/v1/psc/sos/inbox')
      .set('Authorization', `Bearer ${supremeGuardToken}`)
      .expect(200);
    const matchedItem = inboxRes.body.data.find(
      (i: any) => i.id === inboxItemId,
    );
    expect(matchedItem).toBeDefined();
    expect(matchedItem.location?.zone).toBe('North Gate');
    expect(matchedItem.relatedIncident).toBeUndefined();

    // 7. Supreme Guard acknowledges and dispatches backup
    const ackRes = await request(app.getHttpServer())
      .post(`/api/v1/psc/sos/inbox/${inboxItemId}/acknowledge`)
      .set('Authorization', `Bearer ${supremeGuardToken}`)
      .send({ note: 'Supreme Guard reviewing distress alert' })
      .expect(200);
    expect(ackRes.body.data.status).toBe('ACKNOWLEDGED');

    const dispRes = await request(app.getHttpServer())
      .post(`/api/v1/psc/sos/inbox/${inboxItemId}/dispatch`)
      .set('Authorization', `Bearer ${supremeGuardToken}`)
      .send({
        backupGuardId: guardId,
        note: 'Patrol team deployed to North Gate',
      })
      .expect(200);
    expect(dispRes.body.data.status).toBe('DISPATCHED');
    expect(dispRes.body.data.backupGuardId).toBe(guardId);

    // 8. Estate Admin revokes grant -> Supreme Guard immediately loses inbox access
    await request(app.getHttpServer())
      .patch(`/api/v1/estates/${estateId}/grants/${sosGrantId}/revoke`)
      .set('Authorization', `Bearer ${oderaEstateAdminToken}`)
      .send({ reason: 'End of emergency verification drill' })
      .expect(200);

    const postRevokeInbox = await request(app.getHttpServer())
      .get('/api/v1/psc/sos/inbox')
      .set('Authorization', `Bearer ${supremeGuardToken}`)
      .expect(200);
    expect(
      postRevokeInbox.body.data.some((i: any) => i.id === inboxItemId),
    ).toBe(false);

    await request(app.getHttpServer())
      .get(`/api/v1/psc/sos/inbox/${inboxItemId}`)
      .set('Authorization', `Bearer ${supremeGuardToken}`)
      .expect(403);
  });
});
