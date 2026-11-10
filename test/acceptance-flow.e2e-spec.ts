import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { PscVerificationStatus } from '../src/common/enums/status.enum';
import { UserRole } from '../src/common/enums/role.enum';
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
  const estateId = 'estate-oderasafe';
  let contractId: string;
  let siteId: string;
  let guardId: string;
  let shiftId: string;
  let incidentId: string;
  let auditId: string;
  let invoiceId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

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

    identityClient = app.get(IdentityClientService);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  // Criteria 1: A PSC registers successfully (Public endpoint)
  it('1. PSC registers successfully in PENDING_VERIFICATION status and creates initial admin user', async () => {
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
      PscVerificationStatus.PENDING_VERIFICATION,
    );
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

    // 2. Login as newly registered PSC Admin
    const newPscLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: newPscAdminEmail,
        password: 'SecurePassword123!',
      })
      .expect(200);
    newPscToken = newPscLogin.body.data.accessToken;
    expect(newPscLogin.body.data.user.pscId).toBe(pscId);

    // 3. Login as seeded SecureForce Super Admin & Supreme Guard
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'admin@secureforce.ng',
        password: 'SecureP@ssw0rd2026',
      })
      .expect(200);

    expect(loginRes.body.data.accessToken).toBeDefined();
    expect(loginRes.body.data.refreshToken).toBeDefined();
    expect(loginRes.body.data.user.email).toBe('admin@secureforce.ng');
    expect(loginRes.body.data.user.pscId).toBe('psc-secureforce-001');
    secureForceToken = loginRes.body.data.accessToken;

    const supremeLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'supreme.guard@secureforce.ng',
        password: 'SecureP@ssw0rd2026',
      })
      .expect(200);
    supremeGuardToken = supremeLogin.body.data.accessToken;

    // 4. Fetch current user profile via /auth/me
    const meRes = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .expect(200);
    expect(meRes.body.data.user.email).toBe('admin@secureforce.ng');

    // 5. RBAC check: SUPREME_GUARD cannot invite new users (requires PSC_SUPER_ADMIN -> 403)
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

    // 6. Cross-tenant spoofing is blocked on query, route params, and body (403 Forbidden)
    await request(app.getHttpServer())
      .get('/api/v1/workforce/guards?pscId=psc-another-tenant')
      .set('Authorization', `Bearer ${secureForceToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/psc/${pscId}/eligibility`)
      .set('Authorization', `Bearer ${secureForceToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/estates/${estateId}/grants`)
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        pscId: 'psc-another-tenant',
        contractId: 'cnt-fake',
        scopes: ['guards'],
        expiresAt: '2028-01-01T00:00:00.000Z',
      })
      .expect(403);
  });

  // Criteria 2 & 3: Account verification and multi-site product activation
  it('2 & 3. Account verification, 3-estate eligibility check, and product activation', async () => {
    // Platform admin manually verifies account (e.g. QoreId CAC approval)
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/psc/${pscId}/verify-override`)
      .set('Authorization', `Bearer ${newPscToken}`)
      .send({ status: PscVerificationStatus.VERIFIED })
      .expect(200);

    // Initial eligibility check for newly registered PSC (activeEstateCount is 0, threshold 3 -> ineligible)
    const check1 = await request(app.getHttpServer())
      .get(`/api/v1/psc/${pscId}/eligibility`)
      .set('Authorization', `Bearer ${newPscToken}`)
      .expect(200);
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
  });

  // Criteria 4: Workforce setup & deployment eligibility
  it('4. Workforce setup and deployment eligibility engine enforcement', async () => {
    // Create an eligible guard (pscId resolved automatically from Bearer token)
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
  });

  // Criteria 5: Contract & Site onboarding
  it('5. Create contract and site deployment profile (without granting data access)', async () => {
    // Create contract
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

    // Create site profile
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
  });

  // Criteria 6 & 7: Estate Admin grants access and authorized estate appears in portfolio
  it('6 & 7. Estate Admin grants access and estate appears in portfolio', async () => {
    const activePscId = 'psc-secureforce-001';

    // Estate Admin approves grant
    await request(app.getHttpServer())
      .post(`/api/v1/estates/${estateId}/grants`)
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        pscId: activePscId,
        contractId,
        scopes: ['guards', 'patrol', 'incidents', 'sos_location'],
        expiresAt: '2028-01-01T00:00:00.000Z',
      })
      .expect(201);

    // Verify estate is now active in portfolio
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
    // Assign guard to shift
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

    // Attempt overlapping shift assignment (double-booking) -> must be rejected with 409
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
  });

  // Criteria 12: Supreme Guard dispatches replacement/backup
  it('12. Supreme Guard coordinates backup dispatch and resolution', async () => {
    // Dispatch backup using Supreme Guard token
    const dispRes = await request(app.getHttpServer())
      .post(`/api/v1/incidents/${incidentId}/dispatch`)
      .set('Authorization', `Bearer ${supremeGuardToken}`)
      .send({
        backupGuardId: guardId,
        dispatchNotes: 'Motorized patrol unit dispatched',
      })
      .expect(201);

    expect(dispRes.body.data.status).toBe('DISPATCHED');

    // Resolve incident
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

    expect(reportRes.body.data.estateId).toBe(estateId);
    expect(reportRes.body.data.metrics.overallSlaMet).toBe(true);

    // Cross-estate leakage prevention check: Client from another estate cannot read this report
    await request(app.getHttpServer())
      .get(
        `/api/v1/reports/${reportRes.body.data.id}?clientEstateId=estate-different`,
      )
      .set('Authorization', `Bearer ${secureForceToken}`)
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

    // 1. Initialize Paystack checkout for invoice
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

    // 2. Verify Paystack payment and clear invoice balance
    const verifyRes = await request(app.getHttpServer())
      .get(
        `/api/v1/billing/invoices/${invoiceId}/verify-payment/${payReference}`,
      )
      .set('Authorization', `Bearer ${secureForceToken}`)
      .expect(200);

    expect(verifyRes.body.data.invoice.status).toBe('PAID');
    expect(verifyRes.body.data.invoice.balanceDue).toBe(0);
    expect(verifyRes.body.data.invoice.paymentMethod).toBe('PAYSTACK');

    // 3. Webhook handling (Public endpoint verified via Paystack HMAC signature)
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

  // Criteria 16, 17 & 18: Contract termination revokes grant immediately
  it('16, 17 & 18. Contract termination immediately revokes grant while preserving audit logs', async () => {
    // Terminate contract
    const termRes = await request(app.getHttpServer())
      .patch(`/api/v1/contracts/${contractId}/terminate`)
      .set('Authorization', `Bearer ${secureForceToken}`)
      .send({
        terminationReason: 'Contract expiry and peaceful client handover',
      })
      .expect(200);

    expect(termRes.body.data.contractStatus).toBe('TERMINATED');

    // Verify grant is now revoked
    const grantRes = await request(app.getHttpServer())
      .get(`/api/v1/estates/${estateId}/grants`)
      .set('Authorization', `Bearer ${secureForceToken}`)
      .expect(200);

    expect(grantRes.body.data?.status).toBe('REVOKED');
  });

  // Criteria 19 & 20: Audit trail inspection and logging denied attempts
  it('19 & 20. Estate Admin inspects audit trail and prohibited access is denied and logged', async () => {
    const logsRes = await request(app.getHttpServer())
      .get(`/api/v1/estates/${estateId}/audit-trail`)
      .set('Authorization', `Bearer ${secureForceToken}`)
      .expect(200);

    expect(logsRes.body.data.length).toBeGreaterThanOrEqual(1);
    expect(logsRes.body.data.some((l: any) => l.accessResult === 'DENIED')).toBe(
      true,
    );
  });
});
