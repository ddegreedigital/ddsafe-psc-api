import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { UserRole } from '../src/common/enums/role.enum';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import {
  ESTATE_ADMIN_RESOLVER,
  IEstateAdminResolver,
} from '../src/modules/auth/services/estate-admin-resolver.service';
import { IdentityClientService } from '../src/modules/auth/services/identity-client.service';

describe('DDSafe PSC Backend — Missing Endpoints E2E Verification', () => {
  jest.setTimeout(90000);
  let app: INestApplication;
  let identityClient: IdentityClientService;
  let superAdminToken: string;
  let estateAdminToken: string;

  let hiredGuardId: string;
  let createdFirearmId: string;
  const pscId = 'psc-secureforce-001';
  const estateId = 'estate-oderasafe';

  const mockEstateAdminResolver: IEstateAdminResolver = {
    async resolveByEmail(email: string) {
      if (email.trim().toLowerCase() === 'estate.admin@oderasafe.com') {
        return {
          id: 'hub-estate-admin-001',
          email: 'estate.admin@oderasafe.com',
          estateId,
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
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();

    identityClient = app.get(IdentityClientService);
    jest
      .spyOn(identityClient, 'hasServiceCredentials', 'get')
      .mockReturnValue(false);

    superAdminToken = identityClient.signLocalToken({
      sub: 'user-psc-admin-001',
      email: 'admin@secureforce.ng',
      aud: 'psc',
      ptype: 'PSC_USER',
      pscId,
      role: UserRole.PSC_SUPER_ADMIN,
      roles: [UserRole.PSC_SUPER_ADMIN],
      type: 'access',
    });

    estateAdminToken = identityClient.signLocalToken({
      sub: 'hub-estate-admin-001',
      email: 'estate.admin@oderasafe.com',
      aud: 'estate',
      ptype: 'ESTATE_ADMIN',
      estateId,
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

  it('1. Role accounts: invites and updates Inspector, HR Manager, and Finance Manager', async () => {
    const inspRes = await request(app.getHttpServer())
      .post('/api/v1/psc/inspectors')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        fullName: 'Inspector Sani Bello',
        email: `sani-${Date.now()}@secureforce.ng`,
        phone: '+2348031110001',
        assignedSiteIds: ['site-oderasafe-main'],
      })
      .expect(201);

    const inspId = inspRes.body.data.user.id;
    expect(inspRes.body.data.user.role).toBe('INSPECTOR');

    await request(app.getHttpServer())
      .patch(`/api/v1/psc/inspectors/${inspId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ assignedSiteIds: ['site-oderasafe-main', 'site-lekki-02'] })
      .expect(200);

    const hrRes = await request(app.getHttpServer())
      .post('/api/v1/psc/hr-users')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        fullName: 'Adaeze Obi',
        email: `hr-${Date.now()}@secureforce.ng`,
        phone: '+2348031110002',
      })
      .expect(201);
    expect(hrRes.body.data.user.role).toBe('HR_MANAGER');

    const finRes = await request(app.getHttpServer())
      .post('/api/v1/psc/finance-users')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        fullName: 'Tolu Adesina',
        email: `fin-${Date.now()}@secureforce.ng`,
        phone: '+2348031110003',
      })
      .expect(201);
    expect(finRes.body.data.user.role).toBe('FINANCE_MANAGER');
  });

  it('2. Uploads: supports valid PDF upload, rejects spoofed magic bytes, and generates presign fallback', async () => {
    const validPdf = Buffer.from('%PDF-1.7\n%DDSafe\n', 'ascii');
    const uploadRes = await request(app.getHttpServer())
      .post('/api/v1/psc/uploads')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .field('category', 'LICENCE')
      .attach('file', validPdf, {
        filename: 'nscdc-cert.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);

    expect(uploadRes.body.data.key).toBeTruthy();
    expect(uploadRes.body.data.url).toContain('/api/v1/uploads/files/');

    // Fetch uploaded asset
    await request(app.getHttpServer())
      .get(uploadRes.body.data.url)
      .expect(200);

    // Reject spoofed file
    await request(app.getHttpServer())
      .post('/api/v1/psc/uploads')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .field('category', 'COMPLIANCE_DOC')
      .attach('file', Buffer.from('<script>alert(1)</script>'), {
        filename: 'fake.pdf',
        contentType: 'application/pdf',
      })
      .expect(400);

    const presignRes = await request(app.getHttpServer())
      .post('/api/v1/psc/uploads/presign')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        filename: 'evidence.png',
        mimeType: 'image/png',
        category: 'AUDIT_EVIDENCE',
      })
      .expect(201);
    expect(presignRes.body.data.key).toBeTruthy();
  });

  it('3. Recruitment: creates candidate, advances stage, and converts to active guard', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/psc/candidates')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        firstName: 'Ibrahim',
        lastName: 'Lawal',
        email: `ibrahim-${Date.now()}@example.com`,
        phone: `+234806${Math.floor(1000000 + Math.random() * 8999999)}`,
        address: '45 Herbert Macaulay Way, Yaba, Lagos',
        appliedPosition: 'Estate Patrol Officer',
        ninVerified: true,
        guarantorDetails: {
          fullName: 'Alhaji Lawal',
          phone: '+2348035556677',
          address: '10 Bode Thomas, Surulere, Lagos',
          relationship: 'Father',
        },
      })
      .expect(201);

    const candId = createRes.body.data.id;

    await request(app.getHttpServer())
      .patch(`/api/v1/psc/candidates/${candId}/stage`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ toStage: 'OFFERED', notes: 'Passed vetting & medicals' })
      .expect(200);

    const hireRes = await request(app.getHttpServer())
      .post(`/api/v1/psc/candidates/${candId}/hire`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        employeeReferenceNumber: `EMP-HIRE-${Date.now()}`,
        licenceNumber: `NSCDC/GRD/${Date.now()}`,
        licenceIssueDate: '2026-01-01',
        licenceExpiryDate: '2028-12-31',
        basicSalary: 95000,
        housingAllowance: 15000,
        transportAllowance: 10000,
        bankName: 'GTBank',
        bankCode: '058',
        accountNumber: '0123456789',
      })
      .expect(201);

    expect(hireRes.body.data.candidate.stage).toBe('HIRED');
    expect(hireRes.body.data.guard.id).toBeTruthy();
    hiredGuardId = hireRes.body.data.guard.id;

    const listRes = await request(app.getHttpServer())
      .get('/api/v1/psc/candidates')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);
    expect(listRes.body.meta.stageCounts.HIRED).toBeGreaterThanOrEqual(1);
  });

  it('4. Leaves, Overtime & Payroll: approves overtime/unpaid leave, runs payroll, exports CSV, and remits ledgers', async () => {
    const uniqueYear = 2040 + (Date.now() % 50);
    const uniquePeriod = `${uniqueYear}-11`;
    const targetGuardId = hiredGuardId || 'guard-001';

    const leaveRes = await request(app.getHttpServer())
      .post('/api/v1/psc/leaves')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        guardId: targetGuardId,
        leaveType: 'UNPAID',
        startDate: `${uniquePeriod}-10`,
        endDate: `${uniquePeriod}-11`,
        reason: 'Personal family travel',
      })
      .expect(201);

    await request(app.getHttpServer())
      .patch(`/api/v1/psc/leaves/${leaveRes.body.data.id}/approve`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ reviewNotes: 'Approved unpaid leave' })
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/psc/leaves/balances/${targetGuardId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);

    const otRes = await request(app.getHttpServer())
      .post('/api/v1/psc/overtime')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        guardId: targetGuardId,
        estateId,
        workDate: `${uniquePeriod}-05`,
        hoursWorked: 4,
        rateMultiplier: 1.5,
        hourlyBaseRate: 1000,
        reason: 'Emergency gate relief coverage',
      })
      .expect(201);

    await request(app.getHttpServer())
      .patch(`/api/v1/psc/overtime/${otRes.body.data.id}/approve`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ reviewNotes: 'Verified' })
      .expect(200);

    const runRes = await request(app.getHttpServer())
      .post('/api/v1/psc/payroll/runs')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ period: uniquePeriod })
      .expect(201);

    const runId = runRes.body.data.id;
    expect(runRes.body.data.status).toBe('CALCULATED');
    expect(runRes.body.data.totalOvertime).toBeGreaterThanOrEqual(6000);

    const approveRes = await request(app.getHttpServer())
      .patch(`/api/v1/psc/payroll/runs/${runId}/approve`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);

    expect(approveRes.body.data.run.status).toBe('APPROVED');
    expect(approveRes.body.data.statutoryLedgers.length).toBeGreaterThan(0);

    const csvRes = await request(app.getHttpServer())
      .get(`/api/v1/psc/payroll/runs/${runId}/bank-export?format=csv`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);
    expect(csvRes.text).toContain('recipient_name,account_number,bank_code');

    const pensionLedgers = await request(app.getHttpServer())
      .get(`/api/v1/psc/payroll/ledgers/pension?period=${uniquePeriod}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);
    expect(pensionLedgers.body.data.length).toBeGreaterThan(0);

    await request(app.getHttpServer())
      .patch(`/api/v1/psc/payroll/ledgers/${pensionLedgers.body.data[0].id}/remit`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ remittanceReference: `PENCOM-REF-${uniquePeriod}-001` })
      .expect(200);
  });

  it('5. Firearms, Welfare, SLA, NDPA, Client CRM, Inspector Feedback & Auth Logout/Change-Password', async () => {
    const targetGuardId = hiredGuardId || 'guard-001';

    // Ensure ammunition stock & register firearm in DB/memory cleanly
    await request(app.getHttpServer())
      .post('/api/v1/psc/firearms/ammunition/movements')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        calibre: '12-Gauge',
        armoryLocation: 'Ikeja HQ Main Armory',
        movementType: 'RESTOCK',
        quantity: 50,
        notes: 'E2E restock',
      })
      .expect(201);

    const faRes = await request(app.getHttpServer())
      .post('/api/v1/psc/firearms')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        serialNumber: `SN-E2E-${Date.now()}`,
        make: 'Mossberg',
        model: '500 Tactical',
        weaponType: 'PUMP_ACTION',
        calibre: '12-Gauge',
        permitNumber: `NPF/E2E/${Date.now()}`,
        permitExpiryDate: '2029-12-31',
        armoryLocation: 'Ikeja HQ Main Armory',
      })
      .expect(201);
    createdFirearmId = faRes.body.data.id;

    // Firearms issue -> return -> defective inspection
    await request(app.getHttpServer())
      .post(`/api/v1/psc/firearms/${createdFirearmId}/issue`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        guardId: targetGuardId,
        estateId,
        roundsIssued: 10,
        conditionOnAction: 'Serviceable',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/psc/firearms/${createdFirearmId}/return`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        roundsReturned: 10,
        roundsExpended: 0,
        conditionOnAction: 'Clean',
      })
      .expect(201);

    const inspFaRes = await request(app.getHttpServer())
      .post(`/api/v1/psc/firearms/${createdFirearmId}/inspections`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        condition: 'DEFECTIVE',
        serialVerified: true,
        safetyMechanismPassed: false,
        barrelClearPassed: true,
        findings: 'Safety catch sticky; requires armorer repair.',
      })
      .expect(201);
    expect(inspFaRes.body.data.firearm.status).toBe('UNDER_MAINTENANCE');

    // Welfare anonymous complaint & summary
    const compRes = await request(app.getHttpServer())
      .post('/api/v1/psc/welfare/complaints')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        guardId: targetGuardId,
        isAnonymous: true,
        category: 'POST_CONDITIONS',
        subject: 'Guardhouse fan faulty',
        description: 'Fan not working',
      })
      .expect(201);
    expect(compRes.body.data.guardId).toBeUndefined();

    await request(app.getHttpServer())
      .get('/api/v1/psc/welfare/summary')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);

    // SLA policy & breach evaluation
    await request(app.getHttpServer())
      .put('/api/v1/psc/sla/contract-oderasafe-001')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        minAttendanceRatePercent: 99,
        incidentResponseTimeMinutes: 4,
        patrolCoveragePercent: 96,
      })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/psc/sla-breaches/evaluate')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(201);

    // NDPA checklist, retention (Estate Admin), breach 72h tracker & access log
    await request(app.getHttpServer())
      .patch('/api/v1/psc/ndpa/checklist/DPO_DESIGNATION')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ status: 'COMPLIANT', dpoNotes: 'DPO appointed' })
      .expect(200);

    await request(app.getHttpServer())
      .put(`/api/v1/psc/ndpa/retention/${estateId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ rosterLogsRetentionDays: 365, postTerminationAction: 'ARCHIVE_ENCRYPTED' })
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/psc/ndpa/retention/${estateId}`)
      .set('Authorization', `Bearer ${estateAdminToken}`)
      .expect(200);

    const ndpaBreachRes = await request(app.getHttpServer())
      .post('/api/v1/psc/ndpa/breaches')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        estateId,
        title: 'Unattended visitor tablet',
        discoveredAt: new Date().toISOString(),
        severity: 'MEDIUM',
        affectedDataCategories: ['VISITOR_PHONE'],
        estimatedDataSubjectsCount: 12,
        description: 'Tablet recovered after 20 minutes.',
      })
      .expect(201);
    expect(ndpaBreachRes.body.data.is72hWindowBreached).toBe(false);

    await request(app.getHttpServer())
      .get('/api/v1/psc/ndpa-access-log')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);

    // Client CRM & Estate Admin star rating
    const ratingRes = await request(app.getHttpServer())
      .post('/api/v1/psc/client-ratings')
      .set('Authorization', `Bearer ${estateAdminToken}`)
      .send({
        estateId,
        overallStars: 5,
        guardConductStars: 5,
        comment: 'Top-notch gate discipline.',
      })
      .expect(201);

    await request(app.getHttpServer())
      .patch(`/api/v1/psc/client-ratings/${ratingRes.body.data.id}/respond`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ pscResponse: 'Thank you!' })
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/psc/estates')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);

    // Inspector Feedback
    const fbRes = await request(app.getHttpServer())
      .post('/api/v1/psc/inspector-feedback')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        estateId,
        visitDate: '2026-11-01T10:00:00Z',
        turnoutScore: 5,
        alertnessScore: 5,
        postComplianceScore: 5,
        observations: 'All posts manned and alert.',
      })
      .expect(201);
    expect(fbRes.body.data.status).toBe('SUBMITTED');

    // Auth Change Password & Logout revoke tokens
    const cpUserEmail = `cp-${Date.now()}@secureforce.ng`;
    await request(app.getHttpServer())
      .post('/api/v1/psc/hr-users')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        fullName: 'Change Pass Tester',
        email: cpUserEmail,
        phone: '+2348039998877',
        password: 'InitialPass#2026',
      })
      .expect(201);

    const cpLoginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: cpUserEmail, password: 'InitialPass#2026' })
      .expect(200);
    const cpToken = cpLoginRes.body.data.accessToken;

    await request(app.getHttpServer())
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${cpToken}`)
      .send({
        currentPassword: 'InitialPass#2026',
        newPassword: 'UpdatedPass#2026!',
      })
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${cpToken}`)
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: cpUserEmail, password: 'UpdatedPass#2026!' })
      .expect(200);

    const tempToken = identityClient.signLocalToken({
      sub: 'user-psc-admin-001',
      email: 'admin@secureforce.ng',
      aud: 'psc',
      ptype: 'PSC_USER',
      pscId,
      role: UserRole.PSC_SUPER_ADMIN,
      roles: [UserRole.PSC_SUPER_ADMIN],
      type: 'access',
    });

    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${tempToken}`)
      .send({})
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${tempToken}`)
      .expect(401);
  });
});
