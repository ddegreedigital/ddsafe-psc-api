import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import * as crypto from 'crypto';
import { UserRole } from '../../../common/enums/role.enum';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { AuthService } from '../../auth/services/auth.service';
import { IEstateAdminResolver } from '../../auth/services/estate-admin-resolver.service';
import { IdentityClientService } from '../../auth/services/identity-client.service';
import { computeNdpa72hStatus } from '../../ndpa/services/ndpa.service';
import { LocalStorageAdapter } from '../../uploads/adapters/local-storage.adapter';
import { UploadCategory } from '../../uploads/dto/upload-file.dto';
import { UploadsService } from '../../uploads/services/uploads.service';
import { calculateNigerianGuardPayroll } from './nigeria-statutory-calculator';

describe('Missing Endpoints Unit Suites (Guards, Payroll, Uploads, NDPA)', () => {
  describe('JwtAuthGuard route-param isolation, Estate Admin allowlist & token revocation', () => {
    let configService: ConfigService;
    let identityClient: IdentityClientService;
    let authService: AuthService;
    let guard: JwtAuthGuard;

    beforeEach(() => {
      configService = new ConfigService({
        NODE_ENV: 'test',
        AUTH_STRICT_MODE: 'true',
        AUTH_LOCAL_FALLBACK_ENABLED: 'true',
        JWT_SECRET: crypto.randomBytes(32).toString('hex'),
      });
      identityClient = new IdentityClientService(configService);
      const mockPrisma = { isDbConnected: false } as unknown as PrismaService;
      const mockEstateResolver: IEstateAdminResolver = {
        resolveByEmail: async (email) =>
          email === 'estate.admin@oderasafe.com'
            ? {
                id: 'hub-estate-admin-001',
                email,
                estateId: 'estate-oderasafe',
              }
            : null,
      };
      authService = new AuthService(
        mockPrisma,
        identityClient,
        configService,
        mockEstateResolver,
      );
      guard = new JwtAuthGuard(
        new Reflector(),
        configService,
        identityClient,
        authService,
      );
    });

    function makeContext(req: {
      path: string;
      headers: Record<string, string>;
      params?: Record<string, string>;
      query?: Record<string, string>;
      body?: Record<string, unknown>;
    }): ExecutionContext {
      const request = {
        url: req.path,
        path: req.path,
        headers: req.headers,
        params: req.params || {},
        query: req.query || {},
        body: req.body || {},
      };
      return {
        getHandler: () => (() => undefined) as any,
        getClass: () => class Dummy {} as any,
        switchToHttp: () => ({
          getRequest: () => request,
        }),
      } as unknown as ExecutionContext;
    }

    it('allows /psc/payroll/runs/:id for matching PSC user while blocking /psc/:otherPscId', async () => {
      const token = identityClient.signLocalToken({
        sub: 'user-psc-admin-001',
        email: 'admin@secureforce.ng',
        aud: 'psc',
        ptype: 'PSC_USER',
        pscId: 'psc-secureforce-001',
        role: UserRole.PSC_SUPER_ADMIN,
        roles: [UserRole.PSC_SUPER_ADMIN],
        type: 'access',
      });

      const subResourceCtx = makeContext({
        path: '/api/v1/psc/payroll/runs/pr-abc123',
        headers: { authorization: `Bearer ${token}` },
        params: { id: 'pr-abc123' },
      });
      await expect(guard.canActivate(subResourceCtx)).resolves.toBe(true);

      const crossTenantCompanyCtx = makeContext({
        path: '/api/v1/psc/psc-other-999',
        headers: { authorization: `Bearer ${token}` },
        params: { id: 'psc-other-999' },
      });
      await expect(guard.canActivate(crossTenantCompanyCtx)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('enforces ESTATE_ADMIN allowlist and blocks cross-estate retention access', async () => {
      const estateToken = identityClient.signLocalToken({
        sub: 'hub-estate-admin-001',
        email: 'estate.admin@oderasafe.com',
        aud: 'estate',
        ptype: 'ESTATE_ADMIN',
        estateId: 'estate-oderasafe',
        role: UserRole.ESTATE_ADMIN,
        roles: [UserRole.ESTATE_ADMIN],
        type: 'access',
      });

      const allowedRatingsCtx = makeContext({
        path: '/api/v1/psc/client-ratings',
        headers: { authorization: `Bearer ${estateToken}` },
      });
      await expect(guard.canActivate(allowedRatingsCtx)).resolves.toBe(true);

      const allowedRetentionCtx = makeContext({
        path: '/api/v1/psc/ndpa/retention/estate-oderasafe',
        headers: { authorization: `Bearer ${estateToken}` },
        params: { estateId: 'estate-oderasafe' },
      });
      await expect(guard.canActivate(allowedRetentionCtx)).resolves.toBe(true);

      const crossEstateCtx = makeContext({
        path: '/api/v1/psc/ndpa/retention/estate-other-999',
        headers: { authorization: `Bearer ${estateToken}` },
        params: { estateId: 'estate-other-999' },
      });
      await expect(guard.canActivate(crossEstateCtx)).rejects.toThrow(
        ForbiddenException,
      );

      const forbiddenPayrollCtx = makeContext({
        path: '/api/v1/psc/payroll/runs',
        headers: { authorization: `Bearer ${estateToken}` },
      });
      await expect(guard.canActivate(forbiddenPayrollCtx)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('rejects access token with 401 after POST /auth/logout', async () => {
      const token = identityClient.signLocalToken({
        sub: 'user-psc-admin-001',
        email: 'admin@secureforce.ng',
        aud: 'psc',
        ptype: 'PSC_USER',
        pscId: 'psc-secureforce-001',
        role: UserRole.PSC_SUPER_ADMIN,
        roles: [UserRole.PSC_SUPER_ADMIN],
        type: 'access',
      });

      await authService.logout(
        {
          id: 'user-psc-admin-001',
          email: 'admin@secureforce.ng',
          principalType: 'PSC_USER',
          pscId: 'psc-secureforce-001',
          roles: [UserRole.PSC_SUPER_ADMIN],
        },
        token,
        {},
      );

      const ctx = makeContext({
        path: '/api/v1/psc/clients',
        headers: { authorization: `Bearer ${token}` },
      });
      await expect(guard.canActivate(ctx)).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('Nigerian Statutory Payroll Calculator', () => {
    it('exempts earners at or below 70,000 NGN minimum wage from PAYE while computing 8%/10% PenCom', () => {
      const calc = calculateNigerianGuardPayroll({
        basicSalary: 50000,
        housingAllowance: 10000,
        transportAllowance: 10000,
      });

      expect(calc.grossPay).toBe(70000);
      expect(calc.employeePension).toBe(5600);
      expect(calc.employerPension).toBe(7000);
      expect(calc.payeTax).toBe(0);
      expect(calc.netPay).toBe(64400);
    });

    it('computes CRA, PITA graduated PAYE, PenCom split, and unpaid leave proration above minimum wage', () => {
      const full = calculateNigerianGuardPayroll({
        basicSalary: 150000,
        housingAllowance: 50000,
        transportAllowance: 30000,
        overtimePay: 20000,
      });

      // BHT = 230,000 -> 8% employee = 18,400, 10% employer = 23,000
      expect(full.grossPay).toBe(250000);
      expect(full.employeePension).toBe(18400);
      expect(full.employerPension).toBe(23000);
      expect(full.payeTax).toBeGreaterThan(0);
      expect(full.netPay).toBe(
        Math.round((full.grossPay - full.employeePension - full.payeTax) * 100) /
          100,
      );

      const prorated = calculateNigerianGuardPayroll({
        basicSalary: 220000,
        unpaidLeaveDays: 2,
        workingDaysInMonth: 22,
      });
      expect(prorated.daysWorked).toBe(20);
      expect(prorated.basicSalary).toBe(200000);
      expect(prorated.unpaidLeaveDeduction).toBe(20000);
    });
  });

  describe('UploadsService MIME & magic-byte validation', () => {
    let uploadsService: UploadsService;

    beforeEach(() => {
      const config = new ConfigService({ API_PREFIX: 'api/v1' });
      const localAdapter = new LocalStorageAdapter(config);
      uploadsService = new UploadsService(localAdapter);
    });

    it('accepts valid PDF and PNG magic bytes', async () => {
      const pdfBytes = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n', 'ascii');
      const res = await uploadsService.uploadSingle({
        file: {
          originalname: 'nscdc.pdf',
          mimetype: 'application/pdf',
          size: pdfBytes.length,
          buffer: pdfBytes,
        } as Express.Multer.File,
        category: UploadCategory.COMPLIANCE_DOC,
      });
      expect(res.mimeType).toBe('application/pdf');
      expect(res.url).toContain('/api/v1/uploads/files/');

      const pngBytes = Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
      ]);
      const pngRes = await uploadsService.uploadSingle({
        file: {
          originalname: 'photo.png',
          mimetype: 'image/png',
          size: pngBytes.length,
          buffer: pngBytes,
        } as Express.Multer.File,
        category: UploadCategory.AUDIT_EVIDENCE,
      });
      expect(pngRes.mimeType).toBe('image/png');
    });

    it('rejects disguised HTML/script or executable files claiming application/pdf', async () => {
      const fakePdf = Buffer.from('<script>alert("xss")</script>', 'utf8');
      await expect(
        uploadsService.uploadSingle({
          file: {
            originalname: 'exploit.pdf',
            mimetype: 'application/pdf',
            size: fakePdf.length,
            buffer: fakePdf,
          } as Express.Multer.File,
          category: UploadCategory.COMPLIANCE_DOC,
        }),
      ).rejects.toThrow(/magic bytes/i);
    });
  });

  describe('NDPA 2023 72-Hour Breach Deadline Math', () => {
    it('computes 72h deadline and flags breached windows', () => {
      const discovered = new Date('2026-11-01T10:00:00.000Z');
      const withinWindow = new Date('2026-11-02T10:00:00.000Z');
      const pastWindow = new Date('2026-11-04T12:00:00.000Z');

      const ok = computeNdpa72hStatus(discovered, undefined, true, withinWindow);
      expect(ok.ndpcNotificationDeadline.toISOString()).toBe(
        '2026-11-04T10:00:00.000Z',
      );
      expect(ok.hoursRemainingTo72h).toBe(48);
      expect(ok.is72hWindowBreached).toBe(false);

      const breached = computeNdpa72hStatus(
        discovered,
        undefined,
        true,
        pastWindow,
      );
      expect(breached.hoursRemainingTo72h).toBe(-2);
      expect(breached.is72hWindowBreached).toBe(true);
    });
  });
});
