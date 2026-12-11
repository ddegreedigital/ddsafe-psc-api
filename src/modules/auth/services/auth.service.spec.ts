import { ConfigService } from '@nestjs/config';
import {
  BadGatewayException,
  BadRequestException,
  ExecutionContext,
  HttpException,
  HttpStatus,
  UnauthorizedException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { AuthRateLimitGuard } from '../../../common/guards/auth-rate-limit.guard';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { UserRole } from '../../../common/enums/role.enum';
import { PscCompanyService } from '../../psc-company/services/psc-company.service';
import { AuthService } from './auth.service';
import { IEstateAdminResolver } from './estate-admin-resolver.service';
import { IdentityClientService } from './identity-client.service';

describe('AuthService & IdentityClientService (Checkpoint 1: T1-T4)', () => {
  let configService: ConfigService;
  let identityClient: IdentityClientService;
  let authService: AuthService;
  let mockPrisma: Partial<PrismaService>;
  let mockEstateResolver: IEstateAdminResolver;

  beforeEach(() => {
    const ephemeralSecret = crypto.randomBytes(48).toString('hex');
    configService = new ConfigService({
      NODE_ENV: 'test',
      AUTH_LOCAL_FALLBACK_ENABLED: 'true',
      IDENTITY_SERVICE_URL: 'https://ddsafe-identity-service.onrender.com',
      IDENTITY_JWKS_URI:
        'https://ddsafe-identity-service.onrender.com/v1/.well-known/jwks.json',
      IDENTITY_PRODUCT_AUDIENCE: 'psc',
      SEED_PLATFORM_ADMIN_PASSWORD: 'SecureP@ssw0rd2026',
      JWT_SECRET: ephemeralSecret,
    });
    identityClient = new IdentityClientService(configService);
    mockPrisma = {
      isDbConnected: false,
    };
    mockEstateResolver = {
      resolveByEmail: jest.fn(async (email: string) => {
        if (email === 'estate.admin@oderasafe.com') {
          return {
            id: 'hub-estate-admin-001',
            email: 'estate.admin@oderasafe.com',
            estateId: 'estate-oderasafe',
          };
        }
        return null;
      }),
    };
    authService = new AuthService(
      mockPrisma as PrismaService,
      identityClient,
      configService,
      mockEstateResolver,
    );
  });

  function createRs256Token(
    privateKey: crypto.KeyObject,
    claims: Record<string, unknown>,
  ): string {
    const header = Buffer.from(
      JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'identity-rsa-2026-08' }),
    ).toString('base64url');
    const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
    const signature = crypto
      .sign('RSA-SHA256', Buffer.from(`${header}.${payload}`), privateKey)
      .toString('base64url');
    return `${header}.${payload}.${signature}`;
  }

  it('verifies RS256 JWT tokens against Identity Service JWKS and retires local passwordHash on link', async () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
    });
    const publicJwk = publicKey.export({ format: 'jwk' });

    (
      identityClient as unknown as {
        jwksCache: { keys: unknown[]; fetchedAt: number };
      }
    ).jwksCache = {
      keys: [
        {
          ...publicJwk,
          kid: 'identity-rsa-2026-08',
          alg: 'RS256',
          use: 'sig',
        },
      ],
      fetchedAt: Date.now(),
    };

    const now = Math.floor(Date.now() / 1000);
    const rs256Token = createRs256Token(privateKey, {
      sub: 'ident-uuid-991',
      email: 'admin@secureforce.ng',
      aud: 'psc',
      iat: now,
      exp: now + 600,
    });

    const decoded = await identityClient.verifyToken(rs256Token, 'access');
    expect(decoded.sub).toBe('ident-uuid-991');

    const resolvedUser = await authService.resolveUserFromPayload(decoded);
    expect(resolvedUser.email).toBe('admin@secureforce.ng');
    expect(resolvedUser.identityId).toBe('ident-uuid-991');
    expect(resolvedUser.passwordHash).toBeUndefined();

    // Once identityId is linked, local fallback login is permanently blocked for this user
    jest
      .spyOn(identityClient, 'login')
      .mockRejectedValueOnce(new UnauthorizedException('Invalid credentials'));

    await expect(
      authService.login({
        email: 'admin@secureforce.ng',
        password: 'SecureP@ssw0rd2026',
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects RS256 tokens issued for a different product audience on PSC-only verification', async () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
    });
    const publicJwk = publicKey.export({ format: 'jwk' });
    (
      identityClient as unknown as {
        jwksCache: { keys: unknown[]; fetchedAt: number };
      }
    ).jwksCache = {
      keys: [
        {
          ...publicJwk,
          kid: 'identity-rsa-2026-08',
          alg: 'RS256',
          use: 'sig',
        },
      ],
      fetchedAt: Date.now(),
    };

    const now = Math.floor(Date.now() / 1000);
    const crossProductToken = createRs256Token(privateKey, {
      sub: 'ident-uuid-991',
      email: 'admin@secureforce.ng',
      aud: 'oderasafe',
      iat: now,
      exp: now + 600,
    });

    await expect(
      identityClient.verifyToken(crossProductToken, 'access'),
    ).rejects.toThrow('Invalid token audience: expected "psc"');
  });

  it('T2: resolves Platform Admin principal and rejects ptype spoofing across tables', async () => {
    const adminLogin = await authService.login({
      email: 'platform.admin@ddsafe.ng',
      password: 'SecureP@ssw0rd2026',
    });

    expect(adminLogin.user.email).toBe('platform.admin@ddsafe.ng');
    const payload = await identityClient.verifyToken(
      adminLogin.accessToken,
      'access',
      identityClient.allowedGuardAudiences,
    );
    const principal = await authService.resolvePrincipalFromPayload(payload);
    expect(principal.principalType).toBe('PLATFORM_ADMIN');
    expect(principal.roles).toContain(UserRole.D_DEGREE_INTERNAL_ADMIN);

    // Forged local token claiming PLATFORM_ADMIN for a PscUser email must be rejected
    const spoofedToken = identityClient.signLocalToken({
      sub: 'user-psc-admin-001',
      email: 'admin@secureforce.ng',
      ptype: 'PLATFORM_ADMIN',
      aud: 'hub',
      type: 'access',
    });
    const spoofedPayload = await identityClient.verifyToken(
      spoofedToken,
      'access',
      identityClient.allowedGuardAudiences,
    );
    await expect(
      authService.resolvePrincipalFromPayload(spoofedPayload),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('T3: resolves Estate Admin principal from RS256 token with estate audience (`estate`)', async () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
    });
    const publicJwk = publicKey.export({ format: 'jwk' });
    (
      identityClient as unknown as {
        jwksCache: { keys: unknown[]; fetchedAt: number };
      }
    ).jwksCache = {
      keys: [
        {
          ...publicJwk,
          kid: 'identity-rsa-2026-08',
          alg: 'RS256',
          use: 'sig',
        },
      ],
      fetchedAt: Date.now(),
    };

    const now = Math.floor(Date.now() / 1000);
    const estateToken = createRs256Token(privateKey, {
      sub: 'ident-estate-001',
      email: 'estate.admin@oderasafe.com',
      aud: 'estate',
      iat: now,
      exp: now + 600,
    });

    const verified = await identityClient.verifyToken(
      estateToken,
      'access',
      identityClient.allowedGuardAudiences,
    );
    const principal = await authService.resolvePrincipalFromPayload(verified);

    expect(principal.principalType).toBe('ESTATE_ADMIN');
    expect(principal.estateId).toBe('estate-oderasafe');
    expect(principal.roles).toEqual([UserRole.ESTATE_ADMIN]);
  });

  it('T4: keeps company and admin persisted with failed_retryable when Identity Service onboarding fails after commit, and supports resendOnboarding with same Idempotency-Key', async () => {
    const pscCompanyService = new PscCompanyService(
      configService,
      mockPrisma as PrismaService,
      authService,
    );

    const createOnboardingSpy = jest
      .spyOn(identityClient, 'createOnboardingRequest')
      .mockRejectedValueOnce(
        new BadGatewayException('Identity Service timeout during cold start'),
      );

    const company = await pscCompanyService.register({
      legalCompanyName: 'Sentinel Guard Services Ltd',
      tradingName: 'Sentinel',
      companyRegistrationNumber: 'RC-998877',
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
    });

    const adminUser = company.adminUser as { id: string; email: string };
    expect(adminUser).toBeDefined();
    expect(adminUser.email).toBe('tunde@sentinel.ng');
    expect(company.identityOnboarding).toEqual({
      requestId: `psc-user-${adminUser.id}`,
      state: 'failed_retryable',
    });

    // Verify the persisted user can be retried with the exact same deterministic Idempotency-Key
    createOnboardingSpy.mockResolvedValueOnce({
      requestId: `psc-user-${adminUser.id}`,
      state: 'identity_created',
      identityId: 'ident-sentinel-001',
      emailVerification: 'pending',
    });

    const retried = await authService.resendOnboarding(
      company.id,
      adminUser.id,
    );
    expect(createOnboardingSpy).toHaveBeenLastCalledWith(
      'tunde@sentinel.ng',
      `psc-user-${adminUser.id}`,
    );
    expect(retried.onboarding.state).toBe('identity_created');
    expect(retried.user.identityId).toBe('ident-sentinel-001');
  });

  it('rejects tokens missing the required exp claim', async () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
    });
    const publicJwk = publicKey.export({ format: 'jwk' });
    (
      identityClient as unknown as {
        jwksCache: { keys: unknown[]; fetchedAt: number };
      }
    ).jwksCache = {
      keys: [
        {
          ...publicJwk,
          kid: 'identity-rsa-2026-08',
          alg: 'RS256',
          use: 'sig',
        },
      ],
      fetchedAt: Date.now(),
    };

    const noExpToken = createRs256Token(privateKey, {
      sub: 'ident-uuid-991',
      aud: 'psc',
    });

    await expect(
      identityClient.verifyToken(noExpToken, 'access'),
    ).rejects.toThrow('Token missing required exp claim');
  });

  it('never falls back to local password when Identity Service returns 429 Too Many Requests', async () => {
    jest
      .spyOn(identityClient, 'hasServiceCredentials', 'get')
      .mockReturnValue(true);
    jest
      .spyOn(identityClient, 'login')
      .mockRejectedValueOnce(
        new HttpException('Rate limit exceeded', HttpStatus.TOO_MANY_REQUESTS),
      );

    await expect(
      authService.login({
        email: 'admin@secureforce.ng',
        password: 'SecureP@ssw0rd2026',
      }),
    ).rejects.toThrow(HttpException);
  });

  it('enforces token type on refresh and single-use refresh token JTI rotation', async () => {
    const loginRes = await authService.login({
      email: 'admin@secureforce.ng',
      password: 'SecureP@ssw0rd2026',
    });

    await expect(
      authService.refresh({ refreshToken: loginRes.accessToken }),
    ).rejects.toThrow('Access token cannot be used as a refresh token');

    await expect(
      identityClient.verifyToken(loginRes.refreshToken, 'access'),
    ).rejects.toThrow('Refresh token cannot be used as an access token');

    const rotated = await authService.refresh({
      refreshToken: loginRes.refreshToken,
    });
    expect(rotated.accessToken).toBeDefined();
    expect(rotated.refreshToken).not.toBe(loginRes.refreshToken);

    await expect(
      authService.refresh({ refreshToken: loginRes.refreshToken }),
    ).rejects.toThrow('Refresh token has already been used or revoked');
  });

  it('refuses to start in production if JWT_SECRET is weak or default', () => {
    const badProdConfig = new ConfigService({
      NODE_ENV: 'production',
      JWT_SECRET: 'super-secret-psc-jwt-key-change-in-production',
    });
    expect(() => new IdentityClientService(badProdConfig)).toThrow(
      /SECURITY ERROR: JWT_SECRET must be at least 32 characters/,
    );
  });

  it('supports non-blocking hashPasswordAsync & verifyPasswordAsync round-trip with PASSWORD_PEPPER and pre-pepper fallback', async () => {
    const secretJwt = crypto.randomBytes(48).toString('hex');
    const unpepperedClient = new IdentityClientService(
      new ConfigService({
        NODE_ENV: 'test',
        JWT_SECRET: secretJwt,
      }),
    );
    const pepperedClient = new IdentityClientService(
      new ConfigService({
        NODE_ENV: 'test',
        JWT_SECRET: secretJwt,
        PASSWORD_PEPPER: 'unit-test-pepper-secret-2026',
      }),
    );

    const password = 'StrongP@ssword!2026';
    const pepperedHash = await pepperedClient.hashPasswordAsync(password);
    expect(pepperedHash.startsWith('scrypt$32768$8$1$')).toBe(true);
    await expect(
      pepperedClient.verifyPasswordAsync(password, pepperedHash),
    ).resolves.toBe(true);
    await expect(
      pepperedClient.verifyPasswordAsync('WrongPassword!', pepperedHash),
    ).resolves.toBe(false);
    // Unpeppered client cannot verify a peppered hash
    await expect(
      unpepperedClient.verifyPasswordAsync(password, pepperedHash),
    ).resolves.toBe(false);

    // Pre-pepper hash still verifies when PASSWORD_PEPPER is introduced later
    const prePepperHash = await unpepperedClient.hashPasswordAsync(password);
    await expect(
      pepperedClient.verifyPasswordAsync(password, prePepperHash),
    ).resolves.toBe(true);
  });

  it('AuthRateLimitGuard blocks >10 attempts for the same email even when X-Forwarded-For rotates every request', () => {
    const guard = new AuthRateLimitGuard();

    const makeContext = (ip: string, email: string) =>
      ({
        switchToHttp: () => ({
          getRequest: () => ({
            path: '/api/v1/auth/login',
            ip,
            headers: { 'x-forwarded-for': ip },
            body: { email },
          }),
        }),
      }) as unknown as ExecutionContext;

    for (let i = 1; i <= 10; i++) {
      expect(
        guard.canActivate(makeContext(`198.51.100.${i}`, 'victim@ddsafe.ng')),
      ).toBe(true);
    }

    expect(() =>
      guard.canActivate(makeContext('203.0.113.99', 'VICTIM@ddsafe.ng')),
    ).toThrow(HttpException);

    // Unrelated target email from a fresh IP is still permitted
    expect(
      guard.canActivate(makeContext('203.0.113.100', 'other@ddsafe.ng')),
    ).toBe(true);
  });

  it('supports updateUser, soft-deactivation (blocking self-deactivation), and emits ESTATE_ADMIN welcome event on inviteUser', async () => {
    const mockEventEmitter = { emit: jest.fn() } as any;
    const svc = new AuthService(
      mockPrisma as PrismaService,
      identityClient,
      configService,
      mockEstateResolver,
      undefined,
      mockEventEmitter,
    );

    await expect(
      svc.deactivateUser(
        'psc-secureforce-001',
        'user-psc-admin-001',
        'user-psc-admin-001',
      ),
    ).rejects.toThrow(BadRequestException);

    const invited = await svc.inviteUser('psc-secureforce-001', {
      fullName: 'Odera Estate Admin',
      email: 'new.client@oderasafe.ng',
      phone: '+2348099990000',
      jobTitle: 'Estate Manager',
      role: UserRole.ESTATE_ADMIN,
      estateId: 'estate-oderasafe',
    });

    expect(mockEventEmitter.emit).toHaveBeenCalledWith(
      'auth.estate_admin.invited',
      expect.objectContaining({
        pscId: 'psc-secureforce-001',
        userId: invited.user.id,
        email: 'new.client@oderasafe.ng',
        estateId: 'estate-oderasafe',
      }),
    );

    const updated = await svc.updateUser(
      'psc-secureforce-001',
      'user-psc-admin-001',
      invited.user.id,
      { jobTitle: 'Chief Estate Officer' },
    );
    expect(updated.jobTitle).toBe('Chief Estate Officer');

    const deactivated = await svc.deactivateUser(
      'psc-secureforce-001',
      'user-psc-admin-001',
      invited.user.id,
    );
    expect(deactivated.isActive).toBe(false);
  });

  it('authenticateTokenPayload caches principal & non-revoked checks and immediately rejects after revokeToken, logout, changePassword, or deactivateUser', async () => {
    const dbUserRow = {
      id: 'user-db-1',
      pscId: 'psc-db-1',
      identityId: 'ident-db-1',
      fullName: 'Db Admin',
      email: 'db.admin@secureforce.ng',
      phone: '+2348000000001',
      passwordHash: null,
      jobTitle: 'Director',
      role: 'PSC_SUPER_ADMIN',
      estateId: null,
      assignedSiteIds: [],
      department: null,
      passwordChangedAt: null as Date | null,
      isActive: true,
      termsAccepted: true,
      privacyPolicyAccepted: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const revokedFindFirst = jest.fn(async () => null);
    const revokedUpsert = jest.fn(async () => ({}));
    const pscUserFindFirst = jest.fn(async () => dbUserRow);
    const pscUserFindUnique = jest.fn(async () => dbUserRow);
    const pscUserUpdate = jest.fn(async ({ data }: any) => {
      Object.assign(dbUserRow, data);
      return dbUserRow;
    });

    const prismaDb = {
      isDbConnected: true,
      pscRevokedToken: {
        findFirst: revokedFindFirst,
        upsert: revokedUpsert,
      },
      pscUser: {
        findFirst: pscUserFindFirst,
        findUnique: pscUserFindUnique,
        update: pscUserUpdate,
      },
    } as unknown as PrismaService;

    const svc = new AuthService(
      prismaDb,
      identityClient,
      configService,
      mockEstateResolver,
    );

    const token1 = identityClient.signLocalToken({
      sub: 'user-db-1',
      email: 'db.admin@secureforce.ng',
      aud: 'psc',
      ptype: 'PSC_USER',
      type: 'access',
    });
    const payload1 = await identityClient.verifyToken(token1, 'access', ['psc']);

    // First call hits DB once for revocation and once for principal; second call hits caches (0 extra DB queries)
    const p1 = await svc.authenticateTokenPayload(token1, payload1);
    const p2 = await svc.authenticateTokenPayload(token1, payload1);
    expect(p1.id).toBe('user-db-1');
    expect(p2.id).toBe('user-db-1');
    expect(revokedFindFirst).toHaveBeenCalledTimes(1);
    expect(pscUserFindFirst).toHaveBeenCalledTimes(1);

    // 1. Immediate rejection on revokeToken
    await svc.revokeToken({
      rawToken: token1,
      jti: payload1.jti,
      userId: 'user-db-1',
      reason: 'TEST_REVOKE',
    });
    await expect(
      svc.authenticateTokenPayload(token1, payload1),
    ).rejects.toThrow(UnauthorizedException);

    // 2. Immediate rejection on logout(allDevices: true)
    const token2 = identityClient.signLocalToken({
      sub: 'user-db-1',
      email: 'db.admin@secureforce.ng',
      aud: 'psc',
      ptype: 'PSC_USER',
      type: 'access',
    });
    const payload2 = await identityClient.verifyToken(token2, 'access', ['psc']);
    await svc.authenticateTokenPayload(token2, payload2);
    // Backdate iat so passwordCutoff (now) invalidates it immediately even within the same second
    const olderPayload2 = { ...payload2, iat: payload2.iat! - 60 };
    await svc.logout(p1, undefined, { allDevices: true });
    await expect(
      svc.authenticateTokenPayload(token2, olderPayload2),
    ).rejects.toThrow(UnauthorizedException);

    // 3. Immediate rejection on deactivateUser
    const token3 = identityClient.signLocalToken({
      sub: 'user-db-1',
      email: 'db.admin@secureforce.ng',
      aud: 'psc',
      ptype: 'PSC_USER',
      type: 'access',
    });
    const payload3 = await identityClient.verifyToken(token3, 'access', ['psc']);
    await svc.authenticateTokenPayload(token3, payload3);
    await svc.deactivateUser('psc-db-1', 'admin-other', 'user-db-1');
    await expect(
      svc.authenticateTokenPayload(token3, payload3),
    ).rejects.toThrow(/deactivated/i);
  });

  it('disables token revocation caching when AUTH_REVOCATION_CACHE_TTL_MS is 0', async () => {
    const dbUserRow = {
      id: 'user-db-strict',
      pscId: 'psc-db-1',
      identityId: 'ident-db-strict',
      fullName: 'Strict User',
      email: 'strict@secureforce.ng',
      phone: '+2348000000002',
      passwordHash: null,
      jobTitle: 'Admin',
      role: 'PSC_ADMIN',
      estateId: null,
      assignedSiteIds: [],
      department: null,
      passwordChangedAt: null,
      isActive: true,
      termsAccepted: true,
      privacyPolicyAccepted: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const revokedFindFirst = jest.fn(async () => null);
    const prismaDb = {
      isDbConnected: true,
      pscRevokedToken: {
        findFirst: revokedFindFirst,
      },
      pscUser: {
        findFirst: jest.fn(async () => dbUserRow),
      },
    } as unknown as PrismaService;

    const strictConfig = new ConfigService({
      NODE_ENV: 'test',
      AUTH_LOCAL_FALLBACK_ENABLED: 'true',
      IDENTITY_PRODUCT_AUDIENCE: 'psc',
      JWT_SECRET: configService.get<string>('JWT_SECRET'),
      AUTH_REVOCATION_CACHE_TTL_MS: '0',
    });

    const svc = new AuthService(
      prismaDb,
      identityClient,
      strictConfig,
      mockEstateResolver,
    );

    const token = identityClient.signLocalToken({
      sub: 'user-db-strict',
      email: 'strict@secureforce.ng',
      aud: 'psc',
      ptype: 'PSC_USER',
      type: 'access',
    });
    const payload = await identityClient.verifyToken(token, 'access', ['psc']);

    await svc.authenticateTokenPayload(token, payload);
    await svc.authenticateTokenPayload(token, payload);
    await svc.authenticateTokenPayload(token, payload);

    expect(revokedFindFirst).toHaveBeenCalledTimes(3);
  });
});
