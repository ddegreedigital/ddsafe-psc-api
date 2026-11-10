import { ConfigService } from '@nestjs/config';
import {
  HttpException,
  HttpStatus,
  UnauthorizedException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { UserRole } from '../../../common/enums/role.enum';
import { AuthService } from './auth.service';
import { IdentityClientService } from './identity-client.service';

describe('AuthService & IdentityClientService (Security Hardened)', () => {
  let configService: ConfigService;
  let identityClient: IdentityClientService;
  let authService: AuthService;
  let mockPrisma: Partial<PrismaService>;

  beforeEach(() => {
    configService = new ConfigService({
      NODE_ENV: 'test',
      AUTH_LOCAL_FALLBACK_ENABLED: 'true',
      IDENTITY_SERVICE_URL: 'https://ddsafe-identity-service.onrender.com',
      IDENTITY_JWKS_URI:
        'https://ddsafe-identity-service.onrender.com/v1/.well-known/jwks.json',
      IDENTITY_PRODUCT_AUDIENCE: 'psc',
      JWT_SECRET:
        '9f4c8e2a1b7d6f3c5a0e9d8b7c6f5a4e3d2c1b0a9f8e7d6c5b4a3f2e1d0c9b8a',
    });
    identityClient = new IdentityClientService(configService);
    mockPrisma = {
      isDbConnected: false,
    };
    authService = new AuthService(
      mockPrisma as PrismaService,
      identityClient,
      configService,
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

    // Auto-links identityId and clears local passwordHash so dual credentials cannot exist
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

  it('rejects RS256 tokens issued for a different product audience (e.g. oderasafe)', async () => {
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

  it('rejects tampered RS256 tokens', async () => {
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
    const header = Buffer.from(
      JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'identity-rsa-2026-08' }),
    ).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({ sub: 'ident-1', aud: 'psc', exp: now + 600 }),
    ).toString('base64url');
    const tamperedPayload = Buffer.from(
      JSON.stringify({ sub: 'ident-admin-spoof', aud: 'psc', exp: now + 600 }),
    ).toString('base64url');
    const signature = crypto
      .sign('RSA-SHA256', Buffer.from(`${header}.${payload}`), privateKey)
      .toString('base64url');

    await expect(
      identityClient.verifyToken(
        `${header}.${tamperedPayload}.${signature}`,
        'access',
      ),
    ).rejects.toThrow(UnauthorizedException);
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
    jest
      .spyOn(identityClient, 'login')
      .mockRejectedValueOnce(new UnauthorizedException('Not yet onboarded'));

    const loginRes = await authService.login({
      email: 'admin@secureforce.ng',
      password: 'SecureP@ssw0rd2026',
    });

    // 1. Cannot use accessToken at /auth/refresh
    await expect(
      authService.refresh({ refreshToken: loginRes.accessToken }),
    ).rejects.toThrow('Access token cannot be used as a refresh token');

    // 2. Cannot use refreshToken as an access token
    await expect(
      identityClient.verifyToken(loginRes.refreshToken, 'access'),
    ).rejects.toThrow('Refresh token cannot be used as an access token');

    // 3. Valid refresh token succeeds once and rotates
    const rotated = await authService.refresh({
      refreshToken: loginRes.refreshToken,
    });
    expect(rotated.accessToken).toBeDefined();
    expect(rotated.refreshToken).not.toBe(loginRes.refreshToken);

    // 4. Replaying the consumed refresh token is rejected with 401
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

  it('invites a Supreme Guard user and returns onboarding status', async () => {
    const invited = await authService.inviteUser('psc-secureforce-001', {
      fullName: 'Captain Ibrahim Bello',
      email: 'ibrahim.bello@secureforce.ng',
      phone: '+2348055556677',
      jobTitle: 'Regional Operations Commander',
      role: UserRole.SUPREME_GUARD,
      password: 'TempPassword#2026',
    });

    expect(invited.user.email).toBe('ibrahim.bello@secureforce.ng');
    expect(invited.user.role).toBe(UserRole.SUPREME_GUARD);
    expect(invited.onboarding.state).toBe('local_fallback');
  });
});
