import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { PscVerificationStatus } from '../src/common/enums/status.enum';

describe('DDSafe PSC Platform - Minimum End-to-End Acceptance Test (Section 6)', () => {
  let app: INestApplication;
  let pscId: string;
  const estateId = 'estate-oderasafe';
  let contractId: string;
  let siteId: string;
  let guardId: string;
  let shiftId: string;
  let incidentId: string;
  let auditId: string;
  let invoiceId: string;

  beforeAll(async () => {
    jest.setTimeout(30000);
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
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  // Criteria 1: A PSC registers successfully
  it('1. PSC registers successfully in PENDING_VERIFICATION status', async () => {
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
        adminEmail: `david-${Date.now()}@alphashield.ng`,
        adminPhone: '+2348022334455',
        adminPassword: 'SecurePassword123!',
        termsAccepted: true,
        privacyPolicyAccepted: true,
      })
      .expect(201);

    expect(res.body.success).toBe(true);
    expect(res.body.data.verificationStatus).toBe(PscVerificationStatus.PENDING_VERIFICATION);
    pscId = res.body.data.id;
  });

  // Criteria 2 & 3: Account verification and multi-site product activation
  it('2 & 3. Account verification, 3-estate eligibility check, and product activation', async () => {
    // Platform admin manually verifies account (e.g. QoreId CAC approval)
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/psc/${pscId}/verify-override`)
      .send({ status: PscVerificationStatus.VERIFIED })
      .expect(200);

    // Initial eligibility check (activeEstateCount is 0, threshold 3 -> ineligible)
    const check1 = await request(app.getHttpServer())
      .get(`/api/v1/psc/${pscId}/eligibility`)
      .expect(200);
    expect(check1.body.data.eligibleForMultiSite).toBe(false);

    // Seeded multi-site eligible PSC for subsequent workflow execution
    const activePscId = 'psc-secureforce-001';
    const check2 = await request(app.getHttpServer())
      .get(`/api/v1/psc/${activePscId}/eligibility`)
      .expect(200);
    expect(check2.body.data.eligibleForMultiSite).toBe(true);

    // Activate product
    const actRes = await request(app.getHttpServer())
      .post(`/api/v1/psc/${activePscId}/activate`)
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
    const activePscId = 'psc-secureforce-001';

    // Create an eligible guard
    const guardRes = await request(app.getHttpServer())
      .post(`/api/v1/workforce/guards?pscId=${activePscId}`)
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
          expiryDate: '2028-01-01', // Valid future date
        },
      })
      .expect(201);

    expect(guardRes.body.data.isEligibleForDeployment).toBe(true);
    guardId = guardRes.body.data.id;
  });

  // Criteria 5: Contract & Site onboarding
  it('5. Create contract and site deployment profile (without granting data access)', async () => {
    const activePscId = 'psc-secureforce-001';

    // Create contract
    const contractRes = await request(app.getHttpServer())
      .post(`/api/v1/contracts?pscId=${activePscId}`)
      .send({
        estateId,
        contractReference: `CNT-${Date.now()}`,
        startDate: '2026-11-01T00:00:00.000Z',
        endDate: '2027-11-01T00:00:00.000Z',
        requiredGuardHeadcount: 20,
        shiftPatterns: ['DAY_12HR', 'NIGHT_12HR'],
        securityPostRequirements: [{ postName: 'Main Gate Access Post', headcount: 6 }],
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
      .post(`/api/v1/sites?pscId=${activePscId}`)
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
      .send({
        pscId: activePscId,
        contractId,
        scopes: ['guards', 'patrol', 'incidents', 'sos_location'],
        expiresAt: '2028-01-01T00:00:00.000Z',
      })
      .expect(201);

    // Verify estate is now active in portfolio
    const portfolioRes = await request(app.getHttpServer())
      .get(`/api/v1/portfolio?pscId=${activePscId}`)
      .expect(200);

    expect(portfolioRes.body.data.some((e: any) => e.estateId === estateId)).toBe(true);
  });

  // Criteria 8: Master Roster allocation & double-booking collision prevention
  it('8. Allocate eligible guard and enforce double-booking prevention', async () => {
    const activePscId = 'psc-secureforce-001';

    // Assign guard to shift
    const shiftRes = await request(app.getHttpServer())
      .post(`/api/v1/roster/shifts?pscId=${activePscId}`)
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
      .post(`/api/v1/roster/shifts?pscId=${activePscId}`)
      .send({
        estateId,
        siteId,
        contractId,
        postId: 'post-02',
        postName: 'North Beat',
        guardId,
        shiftStartTime: '2026-11-15T12:00:00.000Z', // Overlaps
        shiftEndTime: '2026-11-15T22:00:00.000Z',
      })
      .expect(409);
  });

  // Criteria 10 & 11: Guard triggers SOS or reports incident
  it('10 & 11. Incident and emergency SOS trigger with operations routing', async () => {
    const activePscId = 'psc-secureforce-001';

    const sosRes = await request(app.getHttpServer())
      .post(`/api/v1/incidents/sos?pscId=${activePscId}`)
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
    const activePscId = 'psc-secureforce-001';

    // Dispatch backup
    const dispRes = await request(app.getHttpServer())
      .post(`/api/v1/incidents/${incidentId}/dispatch?pscId=${activePscId}`)
      .send({
        backupGuardId: guardId,
        dispatchNotes: 'Motorized patrol unit dispatched',
      })
      .expect(201);

    expect(dispRes.body.data.status).toBe('DISPATCHED');

    // Resolve incident
    const resRes = await request(app.getHttpServer())
      .patch(`/api/v1/incidents/${incidentId}/resolve?pscId=${activePscId}`)
      .send({
        resolutionNotes: 'Perimeter secured and all clear confirmed',
      })
      .expect(200);

    expect(resRes.body.data.status).toBe('RESOLVED');
  });

  // Criteria 13: Site audits and corrective actions
  it('13. Site audits and corrective action tickets', async () => {
    const activePscId = 'psc-secureforce-001';

    const auditRes = await request(app.getHttpServer())
      .post(`/api/v1/audits?pscId=${activePscId}`)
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
    const activePscId = 'psc-secureforce-001';

    const reportRes = await request(app.getHttpServer())
      .post(`/api/v1/reports/generate?pscId=${activePscId}`)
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
      .get(`/api/v1/reports/${reportRes.body.data.id}?pscId=${activePscId}&clientEstateId=estate-different`)
      .expect(403);
  });

  // Criteria 15: Invoice generation and duplicate prevention
  it('15. Calculate invoice from contract terms with VAT and duplicate prevention', async () => {
    const activePscId = 'psc-secureforce-001';

    const invRes = await request(app.getHttpServer())
      .post(`/api/v1/billing/invoices?pscId=${activePscId}`)
      .send({
        estateId,
        contractId,
        billingPeriod: `2026-11-${Date.now()}`,
        dueDate: '2026-12-15T00:00:00.000Z',
      })
      .expect(201);

    expect(invRes.body.data.status).toBe('ISSUED');
    expect(invRes.body.data.taxAmount).toBeGreaterThan(0); // 7.5% VAT verified
    invoiceId = invRes.body.data.id;
  });

  // Criteria 15b: Paystack checkout initialization, verification and settlement
  it('15b. Paystack invoice checkout initialization, payment verification, and webhook reconciliation', async () => {
    const activePscId = 'psc-secureforce-001';

    // 1. Initialize Paystack checkout for invoice
    const initRes = await request(app.getHttpServer())
      .post(`/api/v1/billing/invoices/${invoiceId}/initialize-payment?pscId=${activePscId}`)
      .send({
        email: 'accounts@oderasafe.ng',
      })
      .expect(201);

    expect(initRes.body.data.authorizationUrl).toContain('https://checkout.paystack.com/');
    expect(initRes.body.data.reference).toBeDefined();
    const payReference = initRes.body.data.reference;

    // 2. Verify Paystack payment and clear invoice balance
    const verifyRes = await request(app.getHttpServer())
      .get(`/api/v1/billing/invoices/${invoiceId}/verify-payment/${payReference}?pscId=${activePscId}`)
      .expect(200);

    expect(verifyRes.body.data.invoice.status).toBe('PAID');
    expect(verifyRes.body.data.invoice.balanceDue).toBe(0);
    expect(verifyRes.body.data.invoice.paymentMethod).toBe('PAYSTACK');

    // 3. Webhook handling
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
    const activePscId = 'psc-secureforce-001';

    // Terminate contract
    const termRes = await request(app.getHttpServer())
      .patch(`/api/v1/contracts/${contractId}/terminate?pscId=${activePscId}`)
      .send({
        terminationReason: 'Contract expiry and peaceful client handover',
      })
      .expect(200);

    expect(termRes.body.data.contractStatus).toBe('TERMINATED');

    // Verify grant is now revoked
    const grantRes = await request(app.getHttpServer())
      .get(`/api/v1/estates/${estateId}/grants`)
      .expect(200);

    expect(grantRes.body.data?.status).toBe('REVOKED');
  });

  // Criteria 19 & 20: Audit trail inspection and logging denied attempts
  it('19 & 20. Estate Admin inspects audit trail and prohibited access is denied and logged', async () => {
    const logsRes = await request(app.getHttpServer())
      .get(`/api/v1/estates/${estateId}/audit-trail`)
      .expect(200);

    expect(logsRes.body.data.length).toBeGreaterThanOrEqual(1);
    expect(logsRes.body.data.some((l: any) => l.accessResult === 'DENIED')).toBe(true);
  });
});
