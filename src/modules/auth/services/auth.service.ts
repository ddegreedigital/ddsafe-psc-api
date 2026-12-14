import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import * as crypto from 'crypto';
import { CurrentUserPayload } from '../../../common/decorators/current-user.decorator';
import { TtlCache } from '../../../common/cache/ttl-cache';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { UserRole } from '../../../common/enums/role.enum';
import {
  ALLOWED_PSC_USER_ROLES,
  ChangePasswordDto,
  ForgotPasswordDto,
  InvitePscUserDto,
  LoginDto,
  LogoutDto,
  RefreshTokenDto,
  ResetPasswordDto,
  SetupPasswordDto,
  UpdatePscUserDto,
  VerifyEmailDto,
} from '../dto/auth.dto';
import { NotificationEvents } from '../../notifications/events/notification-events';
import {
  ESTATE_ADMIN_RESOLVER,
  IEstateAdminResolver,
} from './estate-admin-resolver.service';
import {
  DecodedJwtPayload,
  IdentityClientService,
  OnboardingRequestResult,
} from './identity-client.service';
import { EstateSyncService } from '../../psc-integration/services/estate-sync.service';

export interface PscUserRecord {
  id: string;
  pscId: string;
  identityId?: string;
  fullName: string;
  email: string;
  phone: string;
  passwordHash?: string;
  jobTitle: string;
  role: UserRole;
  estateId?: string;
  guardId?: string;
  assignedSiteIds?: string[];
  department?: string;
  passwordChangedAt?: Date;
  isActive: boolean;
  termsAccepted: boolean;
  privacyPolicyAccepted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface PlatformAdminRecord {
  id: string;
  identityId?: string;
  email: string;
  fullName: string;
  passwordHash?: string;
  passwordChangedAt?: Date;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface RevokedTokenRecord {
  tokenKey: string;
  jti?: string;
  userId: string;
  expiresAt: Date;
  reason: string;
}

export type PublicPscUser = Omit<PscUserRecord, 'passwordHash'>;
export type PublicPlatformAdmin = Omit<PlatformAdminRecord, 'passwordHash'> & {
  role: UserRole.D_DEGREE_INTERNAL_ADMIN;
  principalType: 'PLATFORM_ADMIN';
};

interface CachedPrincipalEntry {
  principal: CurrentUserPayload;
  passwordChangedAt: Date | null;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly testMemoryUsers: Map<string, PscUserRecord> = new Map();
  private readonly testMemoryPlatformAdmins: Map<string, PlatformAdminRecord> =
    new Map();
  private readonly consumedRefreshTokenJtis: Set<string> = new Set();
  private readonly revokedTokens: Map<string, RevokedTokenRecord> = new Map();
  private readonly passwordCutoffByUserId: Map<string, Date> = new Map();
  private readonly tokenNotRevokedCache = new TtlCache<string, true>(2000, 15_000);
  private readonly principalCache = new TtlCache<string, CachedPrincipalEntry>(
    1000,
    30_000,
  );
  private readonly passwordCutoffCache = new TtlCache<string, Date | null>(
    2000,
    30_000,
  );
  private readonly revocationCacheTtlMs: number;
  private readonly principalCacheTtlMs: number;
  private memorySeeded = false;
  private readonly isTestEnv: boolean;

  constructor(
    private readonly prisma: PrismaService,
    private readonly identityClient: IdentityClientService,
    private readonly configService: ConfigService,
    @Optional()
    @Inject(ESTATE_ADMIN_RESOLVER)
    private readonly estateAdminResolver?: IEstateAdminResolver,
    @Optional()
    private readonly estateSyncService?: EstateSyncService,
    @Optional()
    private readonly eventEmitter?: EventEmitter2,
  ) {
    this.isTestEnv =
      this.configService.get<string>('NODE_ENV', 'development') === 'test';
    const rawRevocationTtl = Number(
      this.configService.get<string>('AUTH_REVOCATION_CACHE_TTL_MS', '15000'),
    );
    this.revocationCacheTtlMs =
      Number.isFinite(rawRevocationTtl) && rawRevocationTtl >= 0
        ? rawRevocationTtl
        : 15_000;
    const rawPrincipalTtl = Number(
      this.configService.get<string>('AUTH_PRINCIPAL_CACHE_TTL_MS', '30000'),
    );
    this.principalCacheTtlMs =
      Number.isFinite(rawPrincipalTtl) && rawPrincipalTtl >= 0
        ? rawPrincipalTtl
        : 30_000;
  }

  private get useMemoryStore(): boolean {
    if (!this.prisma.isDbConnected) {
      this.ensureMemorySeeded();
      return true;
    }
    return false;
  }

  private ensureMemorySeeded(): void {
    if (this.memorySeeded) return;
    this.memorySeeded = true;
    this.seedTestMemoryUsers();
  }

  private invalidatePrincipalCache(userId?: string, email?: string): void {
    const normalizedEmail = email?.trim().toLowerCase();
    this.principalCache.deleteWhere((key, value) => {
      if (userId && (value.principal.id === userId || key.includes(`:${userId}:`))) {
        return true;
      }
      if (
        normalizedEmail &&
        (value.principal.email === normalizedEmail ||
          key.endsWith(`:${normalizedEmail}`))
      ) {
        return true;
      }
      return false;
    });
    if (userId) {
      this.passwordCutoffCache.delete(userId);
    }
  }

  private seedTestMemoryUsers(): void {
    const defaultPasswordHash =
      this.identityClient.hashPassword('SecureP@ssw0rd2026');

    const superAdmin: PscUserRecord = {
      id: 'user-psc-admin-001',
      pscId: 'psc-secureforce-001',
      fullName: 'Adeyemi Balogun',
      email: 'admin@secureforce.ng',
      phone: '+2348012345678',
      passwordHash: defaultPasswordHash,
      jobTitle: 'Managing Director',
      role: UserRole.PSC_SUPER_ADMIN,
      isActive: true,
      termsAccepted: true,
      privacyPolicyAccepted: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const supremeGuard: PscUserRecord = {
      id: 'user-psc-supreme-001',
      pscId: 'psc-secureforce-001',
      fullName: 'Commander Musa Danjuma',
      email: 'supreme.guard@secureforce.ng',
      phone: '+2348023456789',
      passwordHash: defaultPasswordHash,
      jobTitle: 'Chief Operations Officer (Supreme Guard)',
      role: UserRole.SUPREME_GUARD,
      isActive: true,
      termsAccepted: true,
      privacyPolicyAccepted: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const platformAdmin: PlatformAdminRecord = {
      id: 'user-platform-admin-001',
      email: 'platform.admin@ddsafe.ng',
      fullName: 'D-Degree Platform Compliance Admin',
      passwordHash: defaultPasswordHash,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.testMemoryUsers.set(superAdmin.id, superAdmin);
    this.testMemoryUsers.set(supremeGuard.id, supremeGuard);
    this.testMemoryPlatformAdmins.set(platformAdmin.id, platformAdmin);
  }

  hashPassword(password: string): string {
    return this.identityClient.hashPassword(password);
  }

  async hashPasswordAsync(password: string): Promise<string> {
    return this.identityClient.hashPasswordAsync(password);
  }

  /**
   * Ensures an email does not already exist in either `PscUser` or `PscPlatformAdmin`.
   */
  async ensureEmailAvailableAcrossTables(email: string): Promise<void> {
    const normalized = email.trim().toLowerCase();
    const [existingPscUser, existingPlatformAdmin] = await Promise.all([
      this.findByEmail(normalized),
      this.findPlatformAdminByEmail(normalized),
    ]);
    if (existingPscUser || existingPlatformAdmin) {
      throw new ConflictException(
        `An account with email ${normalized} already exists`,
      );
    }
  }

  /**
   * Authenticates a PSC user (`product: "psc"`) or D-Degree Platform Admin (`product: "hub"`)
   * via DDSafe Identity Service, or falls back to local staging credentials strictly when:
   * 1. `AUTH_LOCAL_FALLBACK_ENABLED=true` and `NODE_ENV !== 'production'`
   * 2. The account has not yet been linked to an Identity Service `identityId`
   * 3. The Identity Service did not reject with 429 Too Many Requests
   */
  async login(dto: LoginDto) {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const [localPscUser, localPlatformAdmin] = await Promise.all([
      this.findByEmail(normalizedEmail),
      this.findPlatformAdminByEmail(normalizedEmail),
    ]);

    const targetProduct = localPlatformAdmin
      ? this.identityClient.hubAudience
      : this.identityClient.productAudience;

    const hasLinkedIdentity = Boolean(
      localPscUser?.identityId || localPlatformAdmin?.identityId,
    );
    const hasLocalPassword = Boolean(
      localPscUser?.passwordHash || localPlatformAdmin?.passwordHash,
    );

    const shouldTryIdentityServiceFirst =
      this.identityClient.hasServiceCredentials ||
      !this.identityClient.isLocalFallbackAllowed ||
      (!localPscUser && !localPlatformAdmin) ||
      hasLinkedIdentity ||
      !hasLocalPassword;

    if (shouldTryIdentityServiceFirst) {
      try {
        const tokens = await this.identityClient.login(
          normalizedEmail,
          dto.password,
          targetProduct,
        );
        const payload = await this.identityClient.verifyToken(
          tokens.accessToken,
          'access',
          [targetProduct],
        );
        const principal = await this.resolvePrincipalFromPayload(
          payload,
          normalizedEmail,
        );

        if (principal.principalType === 'PLATFORM_ADMIN') {
          const admin = await this.findPlatformAdminById(principal.id);
          return {
            ...tokens,
            authProvider: 'ddsafe-identity-service',
            user: admin ? this.sanitizePlatformAdmin(admin) : principal,
          };
        }

        const pscUser = await this.findById(principal.id);
        return {
          ...tokens,
          authProvider: 'ddsafe-identity-service',
          mustChangePassword: pscUser ? !pscUser.passwordChangedAt : false,
          user: pscUser ? this.sanitizeUser(pscUser) : principal,
        };
      } catch (identityErr) {
        if (identityErr instanceof ForbiddenException) {
          throw identityErr;
        }
        if (
          identityErr instanceof HttpException &&
          identityErr.getStatus() === 429
        ) {
          throw identityErr;
        }

        const isServerOrNetworkError =
          identityErr instanceof BadGatewayException ||
          (identityErr instanceof HttpException &&
            identityErr.getStatus() >= 500);

        const canAttemptFallback =
          this.identityClient.isLocalFallbackAllowed &&
          (identityErr instanceof UnauthorizedException ||
            isServerOrNetworkError);

        if (!canAttemptFallback) {
          throw identityErr;
        }
      }
    }

    // 2. Local staging fallback ONLY for accounts not yet linked to Identity Service (`!identityId`)
    if (localPlatformAdmin) {
      if (
        localPlatformAdmin.identityId ||
        !(await this.identityClient.verifyPasswordAsync(
          dto.password,
          localPlatformAdmin.passwordHash,
        ))
      ) {
        throw new UnauthorizedException('Invalid email or password');
      }
      if (!localPlatformAdmin.isActive) {
        throw new ForbiddenException('Platform admin account is deactivated');
      }

      const expiresIn = 3600;
      const accessToken = this.identityClient.signLocalToken(
        {
          sub: localPlatformAdmin.id,
          email: localPlatformAdmin.email,
          aud: this.identityClient.hubAudience,
          ptype: 'PLATFORM_ADMIN',
          role: UserRole.D_DEGREE_INTERNAL_ADMIN,
          roles: [UserRole.D_DEGREE_INTERNAL_ADMIN],
          type: 'access',
        },
        expiresIn,
      );
      const refreshToken = this.identityClient.signLocalToken(
        {
          sub: localPlatformAdmin.id,
          email: localPlatformAdmin.email,
          aud: this.identityClient.hubAudience,
          ptype: 'PLATFORM_ADMIN',
          role: UserRole.D_DEGREE_INTERNAL_ADMIN,
          roles: [UserRole.D_DEGREE_INTERNAL_ADMIN],
          type: 'refresh',
        },
        7 * 86400,
      );

      return {
        accessToken,
        tokenType: 'Bearer' as const,
        expiresIn,
        refreshToken,
        authProvider: 'local-staging-fallback',
        user: this.sanitizePlatformAdmin(localPlatformAdmin),
      };
    }

    if (
      !localPscUser ||
      localPscUser.identityId ||
      !(await this.identityClient.verifyPasswordAsync(
        dto.password,
        localPscUser.passwordHash,
      ))
    ) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (!localPscUser.isActive) {
      throw new ForbiddenException('PSC user account is deactivated');
    }

    const expiresIn = 3600;
    const isEstateAdminRole = localPscUser.role === UserRole.ESTATE_ADMIN;
    const accessToken = this.identityClient.signLocalToken(
      {
        sub: localPscUser.id,
        email: localPscUser.email,
        aud: isEstateAdminRole
          ? this.identityClient.estateAudience
          : this.identityClient.productAudience,
        ptype: isEstateAdminRole ? 'ESTATE_ADMIN' : 'PSC_USER',
        pscId: localPscUser.pscId,
        ...(localPscUser.estateId ? { estateId: localPscUser.estateId } : {}),
        ...(localPscUser.guardId ? { guardId: localPscUser.guardId } : {}),
        role: localPscUser.role,
        roles: [localPscUser.role],
        type: 'access',
      },
      expiresIn,
    );
    const refreshToken = this.identityClient.signLocalToken(
      {
        sub: localPscUser.id,
        email: localPscUser.email,
        aud: isEstateAdminRole
          ? this.identityClient.estateAudience
          : this.identityClient.productAudience,
        ptype: isEstateAdminRole ? 'ESTATE_ADMIN' : 'PSC_USER',
        pscId: localPscUser.pscId,
        ...(localPscUser.estateId ? { estateId: localPscUser.estateId } : {}),
        ...(localPscUser.guardId ? { guardId: localPscUser.guardId } : {}),
        role: localPscUser.role,
        roles: [localPscUser.role],
        type: 'refresh',
      },
      7 * 86400,
    );

    return {
      accessToken,
      tokenType: 'Bearer' as const,
      expiresIn,
      refreshToken,
      authProvider: 'local-staging-fallback',
      user: this.sanitizeUser(localPscUser),
    };
  }

  /**
   * Rotates a refresh token via DDSafe Identity Service, or rotates a single-use
   * local HS256 refresh token while preserving its original audience (`psc`, `hub`, or `estate`).
   */
  async refresh(dto: RefreshTokenDto) {
    if (this.identityClient.isLocalHs256Token(dto.refreshToken)) {
      const payload = await this.identityClient.verifyToken(
        dto.refreshToken,
        'refresh',
        this.identityClient.allowedGuardAudiences,
      );
      await this.assertTokenNotRevoked(dto.refreshToken, payload);
      if (!payload.jti || this.consumedRefreshTokenJtis.has(payload.jti)) {
        throw new UnauthorizedException(
          'Refresh token has already been used or revoked',
        );
      }

      this.consumedRefreshTokenJtis.add(payload.jti);

      const principal = await this.resolvePrincipalFromPayload(payload);
      const preservedAud =
        principal.principalType === 'PLATFORM_ADMIN'
          ? this.identityClient.hubAudience
          : principal.principalType === 'ESTATE_ADMIN'
            ? this.identityClient.estateAudience
            : this.identityClient.productAudience;

      const expiresIn = 3600;
      const accessToken = this.identityClient.signLocalToken(
        {
          sub: principal.id,
          email: principal.email,
          aud: preservedAud,
          ptype: principal.principalType,
          pscId: principal.pscId,
          estateId: principal.estateId,
          role: principal.roles[0],
          roles: principal.roles,
          type: 'access',
        },
        expiresIn,
      );
      const refreshToken = this.identityClient.signLocalToken(
        {
          sub: principal.id,
          email: principal.email,
          aud: preservedAud,
          ptype: principal.principalType,
          pscId: principal.pscId,
          estateId: principal.estateId,
          role: principal.roles[0],
          roles: principal.roles,
          type: 'refresh',
        },
        7 * 86400,
      );
      return {
        accessToken,
        tokenType: 'Bearer' as const,
        expiresIn,
        refreshToken,
        authProvider: 'local-staging-fallback',
      };
    }

    await this.assertTokenNotRevoked(dto.refreshToken);
    const tokens = await this.identityClient.refresh(dto.refreshToken);
    return {
      ...tokens,
      authProvider: 'ddsafe-identity-service',
    };
  }

  async verifyEmail(dto: VerifyEmailDto) {
    return this.identityClient.completeEmailVerification(dto);
  }

  async setupPassword(dto: SetupPasswordDto) {
    return this.identityClient.setupPassword(dto);
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    return this.identityClient.forgotPassword(dto.email);
  }

  async resetPassword(dto: ResetPasswordDto) {
    return this.identityClient.resetPassword(dto);
  }

  private hashTokenKey(rawToken: string): string {
    return crypto.createHash('sha256').update(rawToken).digest('hex');
  }

  private decodeUnsafeJwtMeta(
    rawToken: string,
  ): { jti?: string; exp?: number; sub?: string } {
    try {
      const parts = rawToken.split('.');
      if (parts.length !== 3) return {};
      return JSON.parse(
        Buffer.from(parts[1], 'base64url').toString('utf8'),
      ) as { jti?: string; exp?: number; sub?: string };
    } catch {
      return {};
    }
  }

  async revokeToken(params: {
    rawToken: string;
    jti?: string;
    userId: string;
    expiresAt?: Date;
    reason: string;
  }): Promise<void> {
    const tokenKey = params.jti || this.hashTokenKey(params.rawToken);
    const expiresAt =
      params.expiresAt || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const record: RevokedTokenRecord = {
      tokenKey,
      jti: params.jti,
      userId: params.userId,
      expiresAt,
      reason: params.reason,
    };
    this.revokedTokens.set(tokenKey, record);

    const shaKey = this.hashTokenKey(params.rawToken);
    if (shaKey !== tokenKey) {
      this.revokedTokens.set(shaKey, { ...record, tokenKey: shaKey });
    }
    this.tokenNotRevokedCache.deleteWhere(
      (key) =>
        key.includes(tokenKey) ||
        key.includes(shaKey) ||
        (params.jti ? key.includes(params.jti) : false),
    );

    if (this.prisma.isDbConnected) {
      try {
        await this.prisma.pscRevokedToken.upsert({
          where: { tokenKey },
          update: { reason: params.reason, expiresAt },
          create: {
            tokenKey,
            jti: params.jti ?? null,
            userId: params.userId,
            expiresAt,
            reason: params.reason,
          },
        });
      } catch {
        // Fallback to in-memory denylist
      }
    }
  }

  async assertTokenNotRevoked(
    rawToken: string,
    payload?: DecodedJwtPayload,
  ): Promise<void> {
    const shaKey = this.hashTokenKey(rawToken);
    const candidateKeys = payload?.jti ? [payload.jti, shaKey] : [shaKey];

    for (const key of candidateKeys) {
      if (this.revokedTokens.has(key)) {
        throw new UnauthorizedException('Token has been revoked');
      }
    }

    await this.checkDbTokenNotRevoked(candidateKeys);

    if (payload && typeof payload.iat === 'number') {
      const sub = payload.sub;
      let cutoff: Date | null | undefined = sub
        ? this.passwordCutoffByUserId.get(sub)
        : undefined;

      if (cutoff === undefined && sub && this.principalCacheTtlMs > 0) {
        cutoff = this.passwordCutoffCache.get(sub);
      }

      if (cutoff === undefined && sub) {
        try {
          const pscUser =
            (await this.findById(sub)) || (await this.findByIdentityId(sub));
          if (pscUser?.passwordChangedAt) {
            cutoff = pscUser.passwordChangedAt;
          } else {
            const admin = await this.findPlatformAdminById(sub);
            cutoff = admin?.passwordChangedAt ?? null;
          }
          if (this.principalCacheTtlMs > 0) {
            this.passwordCutoffCache.set(sub, cutoff, this.principalCacheTtlMs);
          }
        } catch {
          // Ignore transient DB lookup failures during token cutoff check
        }
      }

      if (cutoff && payload.iat < Math.floor(cutoff.getTime() / 1000)) {
        throw new UnauthorizedException(
          'Session invalidated after password change or global logout',
        );
      }
    }
  }

  private async checkDbTokenNotRevoked(candidateKeys: string[]): Promise<void> {
    if (!this.prisma.isDbConnected) {
      return;
    }

    const cacheEnabled = this.revocationCacheTtlMs > 0;
    const cacheKey = candidateKeys.join('|');
    if (cacheEnabled && this.tokenNotRevokedCache.has(cacheKey)) {
      return;
    }

    try {
      const dbRevoked = await this.prisma.pscRevokedToken.findFirst({
        where: { tokenKey: { in: candidateKeys } },
        select: { id: true },
      });
      if (dbRevoked) {
        throw new UnauthorizedException('Token has been revoked');
      }
      if (cacheEnabled) {
        this.tokenNotRevokedCache.set(
          cacheKey,
          true,
          this.revocationCacheTtlMs,
        );
      }
    } catch (err) {
      if (err instanceof UnauthorizedException) throw err;
    }
  }

  /**
   * Combined hot-path auth check used by JwtAuthGuard:
   * runs DB token revocation check and principal resolution in parallel (with short TTL caching)
   * and validates passwordChangedAt cutoff without extra fallback DB queries.
   */
  async authenticateTokenPayload(
    rawToken: string,
    payload: DecodedJwtPayload,
  ): Promise<CurrentUserPayload> {
    const shaKey = this.hashTokenKey(rawToken);
    const candidateKeys = payload?.jti ? [payload.jti, shaKey] : [shaKey];

    for (const key of candidateKeys) {
      if (this.revokedTokens.has(key)) {
        throw new UnauthorizedException('Token has been revoked');
      }
    }

    if (payload && typeof payload.iat === 'number' && payload.sub) {
      const memCutoff = this.passwordCutoffByUserId.get(payload.sub);
      if (memCutoff && payload.iat < Math.floor(memCutoff.getTime() / 1000)) {
        throw new UnauthorizedException(
          'Session invalidated after password change or global logout',
        );
      }
    }

    const [, resolved] = await Promise.all([
      this.checkDbTokenNotRevoked(candidateKeys),
      this.resolvePrincipalEntryFromPayload(payload),
    ]);

    if (payload && typeof payload.iat === 'number') {
      const memCutoff =
        this.passwordCutoffByUserId.get(resolved.principal.id) ??
        (payload.sub ? this.passwordCutoffByUserId.get(payload.sub) : undefined);
      const effectiveCutoff = memCutoff ?? resolved.passwordChangedAt;
      if (
        effectiveCutoff &&
        payload.iat < Math.floor(effectiveCutoff.getTime() / 1000)
      ) {
        throw new UnauthorizedException(
          'Session invalidated after password change or global logout',
        );
      }
    }

    return resolved.principal;
  }

  private async markPasswordCutoff(
    userId: string,
    principalType: CurrentUserPayload['principalType'],
    now: Date,
  ): Promise<void> {
    this.passwordCutoffByUserId.set(userId, now);
    this.passwordCutoffCache.set(userId, now);
    this.invalidatePrincipalCache(userId);

    if (principalType === 'PLATFORM_ADMIN') {
      const memAdmin = this.testMemoryPlatformAdmins.get(userId);
      if (memAdmin) {
        memAdmin.passwordChangedAt = now;
        memAdmin.updatedAt = now;
      }
      if (this.prisma.isDbConnected) {
        await this.prisma.pscPlatformAdmin
          .update({
            where: { id: userId },
            data: { passwordChangedAt: now } as any,
          })
          .catch(() => {});
      }
      return;
    }

    const memUser = this.testMemoryUsers.get(userId);
    if (memUser) {
      memUser.passwordChangedAt = now;
      memUser.updatedAt = now;
    }
    if (this.prisma.isDbConnected) {
      await this.prisma.pscUser
        .update({
          where: { id: userId },
          data: { passwordChangedAt: now },
        })
        .catch(() => {});
    }
  }

  async changePassword(
    currentUser: CurrentUserPayload,
    rawAccessToken: string | undefined,
    dto: ChangePasswordDto,
  ) {
    if (dto.newPassword === dto.currentPassword) {
      throw new BadRequestException(
        'New password must be different from current password',
      );
    }

    const now = new Date();
    const tokenMeta = rawAccessToken
      ? this.decodeUnsafeJwtMeta(rawAccessToken)
      : {};

    const revokeCurrent = async () => {
      if (rawAccessToken) {
        await this.revokeToken({
          rawToken: rawAccessToken,
          jti: tokenMeta.jti,
          userId: currentUser.id,
          expiresAt: tokenMeta.exp
            ? new Date(tokenMeta.exp * 1000)
            : undefined,
          reason: 'PASSWORD_CHANGE',
        });
      }
    };

    if (currentUser.principalType === 'PLATFORM_ADMIN') {
      const admin = await this.findPlatformAdminById(currentUser.id);
      if (!admin) {
        throw new NotFoundException('Platform admin account not found');
      }

      if (!admin.identityId && admin.passwordHash) {
        const valid = await this.identityClient.verifyPasswordAsync(
          dto.currentPassword,
          admin.passwordHash,
        );
        if (!valid) {
          throw new UnauthorizedException('Current password is incorrect');
        }
        const newHash = await this.identityClient.hashPasswordAsync(
          dto.newPassword,
        );
        admin.passwordHash = newHash;
        admin.passwordChangedAt = now;
        admin.updatedAt = now;
        if (this.useMemoryStore) {
          this.testMemoryPlatformAdmins.set(admin.id, admin);
        }
        if (this.prisma.isDbConnected) {
          await this.prisma.pscPlatformAdmin.update({
            where: { id: admin.id },
            data: { passwordHash: newHash },
          });
        }
        await this.markPasswordCutoff(admin.id, 'PLATFORM_ADMIN', now);
        await revokeCurrent();
        return {
          status: 'password_changed',
          authProvider: 'local-staging-fallback',
          reauthenticationRequired: true,
        };
      }

      // Identity-Service linked: verify current password via login then trigger forgot-password reset flow
      await this.identityClient.login(
        admin.email,
        dto.currentPassword,
        this.identityClient.hubAudience,
      );
      await this.identityClient.forgotPassword(admin.email);
      await this.markPasswordCutoff(admin.id, 'PLATFORM_ADMIN', now);
      await revokeCurrent();
      return {
        status: 'password_reset_dispatched',
        authProvider: 'ddsafe-identity-service',
        reauthenticationRequired: true,
      };
    }

    const pscUser = await this.findById(currentUser.id);
    if (pscUser && !pscUser.identityId && pscUser.passwordHash) {
      const valid = await this.identityClient.verifyPasswordAsync(
        dto.currentPassword,
        pscUser.passwordHash,
      );
      if (!valid) {
        throw new UnauthorizedException('Current password is incorrect');
      }
      const newHash = await this.identityClient.hashPasswordAsync(
        dto.newPassword,
      );
      pscUser.passwordHash = newHash;
      pscUser.passwordChangedAt = now;
      pscUser.updatedAt = now;
      if (this.useMemoryStore) {
        this.testMemoryUsers.set(pscUser.id, pscUser);
      }
      if (this.prisma.isDbConnected) {
        await this.prisma.pscUser.update({
          where: { id: pscUser.id },
          data: { passwordHash: newHash, passwordChangedAt: now },
        });
      }
      await this.markPasswordCutoff(pscUser.id, currentUser.principalType, now);
      await revokeCurrent();
      return {
        status: 'password_changed',
        authProvider: 'local-staging-fallback',
        reauthenticationRequired: true,
      };
    }

    const targetProduct =
      currentUser.principalType === 'ESTATE_ADMIN'
        ? this.identityClient.estateAudience
        : this.identityClient.productAudience;

    await this.identityClient.login(
      currentUser.email,
      dto.currentPassword,
      targetProduct,
    );
    await this.identityClient.forgotPassword(currentUser.email);
    await this.markPasswordCutoff(currentUser.id, currentUser.principalType, now);
    await revokeCurrent();
    return {
      status: 'password_reset_dispatched',
      authProvider: 'ddsafe-identity-service',
      reauthenticationRequired: true,
    };
  }

  async logout(
    currentUser: CurrentUserPayload,
    rawAccessToken: string | undefined,
    dto: LogoutDto,
  ) {
    const tokenMeta = rawAccessToken
      ? this.decodeUnsafeJwtMeta(rawAccessToken)
      : {};

    if (rawAccessToken) {
      await this.revokeToken({
        rawToken: rawAccessToken,
        jti: tokenMeta.jti,
        userId: currentUser.id,
        expiresAt: tokenMeta.exp ? new Date(tokenMeta.exp * 1000) : undefined,
        reason: dto.allDevices ? 'LOGOUT_ALL_DEVICES' : 'LOGOUT',
      });
    }

    if (dto.refreshToken) {
      const refreshMeta = this.decodeUnsafeJwtMeta(dto.refreshToken);
      if (refreshMeta.jti) {
        this.consumedRefreshTokenJtis.add(refreshMeta.jti);
      }
      await this.revokeToken({
        rawToken: dto.refreshToken,
        jti: refreshMeta.jti,
        userId: currentUser.id,
        expiresAt: refreshMeta.exp
          ? new Date(refreshMeta.exp * 1000)
          : undefined,
        reason: 'LOGOUT_REFRESH',
      });
    }

    if (dto.allDevices) {
      await this.markPasswordCutoff(
        currentUser.id,
        currentUser.principalType,
        new Date(),
      );
    }

    return {
      loggedOut: true,
      allDevices: Boolean(dto.allDevices),
      revokedAt: new Date().toISOString(),
    };
  }

  async getProfile(currentUser: CurrentUserPayload) {
    if (currentUser.principalType === 'PLATFORM_ADMIN') {
      const admin = await this.findPlatformAdminById(currentUser.id);
      if (!admin) {
        throw new NotFoundException(
          `Platform admin ${currentUser.id} not found`,
        );
      }
      return {
        user: this.sanitizePlatformAdmin(admin),
        company: null,
      };
    }

    if (currentUser.principalType === 'ESTATE_ADMIN') {
      return {
        user: currentUser,
        company: null,
      };
    }

    const [user, company] = await Promise.all([
      this.findById(currentUser.id),
      this.prisma.isDbConnected && currentUser.pscId
        ? this.prisma.pscCompany.findUnique({
            where: { id: currentUser.pscId },
          })
        : Promise.resolve(null),
    ]);
    if (!user) {
      throw new NotFoundException(`PSC user ${currentUser.id} not found`);
    }

    let resolvedCompany: Record<string, unknown> | null = company;
    if (!resolvedCompany && this.prisma.isDbConnected && user.pscId !== currentUser.pscId) {
      resolvedCompany = await this.prisma.pscCompany.findUnique({
        where: { id: user.pscId },
      });
    }

    return {
      user: this.sanitizeUser(user),
      company: resolvedCompany,
    };
  }

  /**
   * Step 1 of T4: Creates the initial PSC_SUPER_ADMIN row inside a database transaction
   * WITHOUT making any remote HTTP calls or running scrypt inside the transaction.
   */
  async createInitialAdminInTransaction(
    params: {
      pscId: string;
      fullName: string;
      email: string;
      phone: string;
      jobTitle: string;
      password: string;
      passwordHash?: string;
      termsAccepted: boolean;
      privacyPolicyAccepted: boolean;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<PublicPscUser> {
    const email = params.email.trim().toLowerCase();
    if (!tx) {
      await this.ensureEmailAvailableAcrossTables(email);
    }

    const passwordHash =
      params.passwordHash ||
      (await this.identityClient.hashPasswordAsync(params.password));
    const id = crypto.randomUUID();
    const record: PscUserRecord = {
      id,
      pscId: params.pscId,
      fullName: params.fullName,
      email,
      phone: params.phone,
      passwordHash,
      jobTitle: params.jobTitle,
      role: UserRole.PSC_SUPER_ADMIN,
      isActive: true,
      termsAccepted: params.termsAccepted,
      privacyPolicyAccepted: params.privacyPolicyAccepted,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    if (this.prisma.isDbConnected) {
      const client = tx || this.prisma;
      try {
        const created = await client.pscUser.create({
          data: {
            id,
            pscId: record.pscId,
            identityId: null,
            fullName: record.fullName,
            email: record.email,
            phone: record.phone,
            passwordHash: record.passwordHash ?? null,
            jobTitle: record.jobTitle,
            role: 'PSC_SUPER_ADMIN',
            isActive: true,
            termsAccepted: record.termsAccepted,
            privacyPolicyAccepted: record.privacyPolicyAccepted,
          },
        });
        return this.sanitizeUser(this.mapFromDb(created));
      } catch (err) {
        if ((err as { code?: string })?.code === 'P2002') {
          throw new ConflictException(
            `A PSC user with email ${email} already exists`,
          );
        }
        throw err;
      }
    }

    if (this.useMemoryStore) {
      this.testMemoryUsers.set(id, record);
    }

    return this.sanitizeUser(record);
  }

  /**
   * Step 2 of T4: Triggers DDSafe Identity Service onboarding AFTER the database
   * transaction commits. Only transient failures (timeouts, 5xx, 429) return
   * `{ state: 'failed_retryable' }`; permanent 4xx errors are rethrown.
   */
  async triggerOnboardingAfterCommit(
    userId: string,
    email: string,
  ): Promise<{
    user: PublicPscUser;
    onboarding: OnboardingRequestResult;
  }> {
    const idempotencyKey = `psc-user-${userId}`;
    let onboarding: OnboardingRequestResult;

    try {
      onboarding = await this.identityClient.createOnboardingRequest(
        email,
        idempotencyKey,
      );
    } catch (err) {
      const isRetryable =
        err instanceof BadGatewayException ||
        (err instanceof HttpException &&
          (err.getStatus() >= 500 ||
            err.getStatus() === 429 ||
            err.getStatus() === 408));

      if (!isRetryable) {
        throw err;
      }

      this.logger.warn(
        `Identity Service onboarding failed after DB commit for user ${userId} (${email}): ${(err as Error).message}`,
      );
      const current = await this.findById(userId);
      if (!current) {
        throw new NotFoundException(`PSC user ${userId} not found`);
      }
      await this.estateSyncService?.enqueueMemberSync(current);
      return {
        user: this.sanitizeUser(current),
        onboarding: {
          requestId: idempotencyKey,
          state: 'failed_retryable',
        },
      };
    }

    if (onboarding.identityId) {
      if (this.prisma.isDbConnected) {
        const updated = await this.prisma.pscUser.update({
          where: { id: userId },
          data: {
            identityId: onboarding.identityId,
            passwordHash: null,
          },
        });
        const mapped = this.mapFromDb(updated);
        this.invalidatePrincipalCache(mapped.id, mapped.email);
        await this.estateSyncService?.enqueueMemberSync(mapped);
        return {
          user: this.sanitizeUser(mapped),
          onboarding,
        };
      }

      if (this.useMemoryStore) {
        const memUser = this.testMemoryUsers.get(userId);
        if (memUser) {
          memUser.identityId = onboarding.identityId;
          memUser.passwordHash = undefined;
          this.testMemoryUsers.set(userId, memUser);
          await this.estateSyncService?.enqueueMemberSync(memUser);
          return {
            user: this.sanitizeUser(memUser),
            onboarding,
          };
        }
      }
    }

    const current = await this.findById(userId);
    if (!current) {
      throw new NotFoundException(`PSC user ${userId} not found`);
    }
    await this.estateSyncService?.enqueueMemberSync(current);
    return {
      user: this.sanitizeUser(current),
      onboarding,
    };
  }

  /**
   * Resends or retries DDSafe Identity Service onboarding for a user in the same PSC tenant
   * using the deterministic idempotency key `'psc-user-' + userId`.
   */
  async resendOnboarding(pscId: string, userId: string) {
    const user = await this.findById(userId);
    if (!user || user.pscId !== pscId) {
      throw new NotFoundException(`PSC user ${userId} not found in this tenant`);
    }
    return this.triggerOnboardingAfterCommit(user.id, user.email);
  }

  /**
   * Invites an additional PSC team member (e.g. SUPREME_GUARD, PSC_ADMIN, INSPECTOR, HR_MANAGER, FINANCE_MANAGER, ESTATE_ADMIN):
   * validates role & cross-table email uniqueness, persists to DB, then triggers onboarding.
   */
  async inviteUser(pscId: string, dto: InvitePscUserDto) {
    if (
      !(ALLOWED_PSC_USER_ROLES as readonly string[]).includes(dto.role)
    ) {
      throw new BadRequestException(
        'role must be one of PSC_SUPER_ADMIN, SUPREME_GUARD, PSC_ADMIN, PSC_BILLING_ADMIN, INSPECTOR, HR_MANAGER, FINANCE_MANAGER, ESTATE_ADMIN, GUARD',
      );
    }

    if (dto.role === UserRole.ESTATE_ADMIN && !dto.estateId?.trim()) {
      throw new BadRequestException(
        'estateId is required when inviting a user with role ESTATE_ADMIN',
      );
    }

    const normalizedGuardId = dto.guardId?.trim() || undefined;
    if (dto.role === UserRole.GUARD) {
      if (!normalizedGuardId) {
        throw new BadRequestException(
          'guardId is required when inviting a user with role GUARD',
        );
      }
      if (this.prisma.isDbConnected) {
        const guard = await this.prisma.pscGuard.findFirst({
          where: { id: normalizedGuardId, pscId },
          select: { id: true },
        });
        if (!guard) {
          throw new NotFoundException(
            `Guard ${normalizedGuardId} not found in this PSC tenant`,
          );
        }
      }
    }

    const email = dto.email.trim().toLowerCase();
    await this.ensureEmailAvailableAcrossTables(email);

    const passwordHash = dto.password
      ? await this.identityClient.hashPasswordAsync(dto.password)
      : undefined;

    const id = crypto.randomUUID();
    const record: PscUserRecord = {
      id,
      pscId,
      fullName: dto.fullName,
      email,
      phone: dto.phone,
      passwordHash,
      jobTitle: dto.jobTitle,
      role: dto.role,
      estateId: dto.estateId?.trim() || undefined,
      guardId: normalizedGuardId,
      assignedSiteIds: dto.assignedSiteIds || [],
      department: dto.department?.trim() || undefined,
      isActive: true,
      termsAccepted: true,
      privacyPolicyAccepted: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    if (this.prisma.isDbConnected) {
      try {
        await this.prisma.pscUser.create({
          data: {
            id,
            pscId,
            identityId: null,
            fullName: record.fullName,
            email: record.email,
            phone: record.phone,
            passwordHash: record.passwordHash ?? null,
            jobTitle: record.jobTitle,
            role: dto.role as any,
            estateId: record.estateId ?? null,
            guardId: record.guardId ?? null,
            assignedSiteIds: (record.assignedSiteIds ?? []) as any,
            department: record.department ?? null,
            isActive: true,
            termsAccepted: true,
            privacyPolicyAccepted: true,
          },
        });
      } catch (err) {
        if ((err as { code?: string })?.code === 'P2002') {
          throw new ConflictException(
            `An account with email ${email} already exists`,
          );
        }
        throw err;
      }
    } else if (this.useMemoryStore) {
      this.testMemoryUsers.set(id, record);
    }

    const result = await this.triggerOnboardingAfterCommit(id, email);

    if (dto.role === UserRole.ESTATE_ADMIN) {
      let pscCompanyName = pscId;
      if (this.prisma.isDbConnected) {
        try {
          const company = await this.prisma.pscCompany.findUnique({
            where: { id: pscId },
            select: { legalCompanyName: true },
          });
          if (company?.legalCompanyName) {
            pscCompanyName = company.legalCompanyName;
          }
        } catch {
          // Best-effort company name lookup
        }
      }
      this.eventEmitter?.emit(NotificationEvents.ESTATE_ADMIN_INVITED, {
        pscId,
        userId: id,
        fullName: dto.fullName,
        email,
        estateId: dto.estateId!.trim(),
        pscCompanyName,
        onboardingState: result.onboarding.state,
      });
    }

    return result;
  }

  async listUsers(pscId: string): Promise<PublicPscUser[]> {
    if (this.prisma.isDbConnected) {
      const rows = await this.prisma.pscUser.findMany({
        where: { pscId },
        orderBy: { createdAt: 'asc' },
      });
      return rows.map((r) => this.sanitizeUser(this.mapFromDb(r)));
    }

    if (this.useMemoryStore) {
      return Array.from(this.testMemoryUsers.values())
        .filter((u) => u.pscId === pscId)
        .map((u) => this.sanitizeUser(u));
    }

    return [];
  }

  async listUsersByRole(
    pscId: string,
    role: UserRole,
  ): Promise<PublicPscUser[]> {
    if (this.prisma.isDbConnected) {
      const rows = await this.prisma.pscUser.findMany({
        where: { pscId, role: role as any },
        orderBy: { createdAt: 'asc' },
      });
      return rows.map((r) => this.sanitizeUser(this.mapFromDb(r)));
    }

    if (this.useMemoryStore) {
      return Array.from(this.testMemoryUsers.values())
        .filter((u) => u.pscId === pscId && u.role === role)
        .map((u) => this.sanitizeUser(u));
    }

    return [];
  }

  async updateUserRoleAccount(
    pscId: string,
    userId: string,
    expectedRole: UserRole,
    patch: {
      fullName?: string;
      phone?: string;
      jobTitle?: string;
      assignedSiteIds?: string[];
      department?: string;
      isActive?: boolean;
    },
  ): Promise<PublicPscUser> {
    const existing = await this.findById(userId);
    if (!existing || existing.pscId !== pscId || existing.role !== expectedRole) {
      throw new NotFoundException(
        `${expectedRole} user ${userId} not found in this PSC tenant`,
      );
    }

    if (this.prisma.isDbConnected) {
      const updated = await this.prisma.pscUser.update({
        where: { id: userId },
        data: {
          ...(patch.fullName !== undefined ? { fullName: patch.fullName } : {}),
          ...(patch.phone !== undefined ? { phone: patch.phone } : {}),
          ...(patch.jobTitle !== undefined ? { jobTitle: patch.jobTitle } : {}),
          ...(patch.assignedSiteIds !== undefined
            ? { assignedSiteIds: patch.assignedSiteIds as any }
            : {}),
          ...(patch.department !== undefined
            ? { department: patch.department }
            : {}),
          ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
        },
      });
      const mapped = this.mapFromDb(updated);
      this.invalidatePrincipalCache(mapped.id, mapped.email);
      return this.sanitizeUser(mapped);
    }

    const updatedRecord: PscUserRecord = {
      ...existing,
      ...(patch.fullName !== undefined ? { fullName: patch.fullName } : {}),
      ...(patch.phone !== undefined ? { phone: patch.phone } : {}),
      ...(patch.jobTitle !== undefined ? { jobTitle: patch.jobTitle } : {}),
      ...(patch.assignedSiteIds !== undefined
        ? { assignedSiteIds: patch.assignedSiteIds }
        : {}),
      ...(patch.department !== undefined
        ? { department: patch.department }
        : {}),
      ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
      updatedAt: new Date(),
    };
    this.testMemoryUsers.set(userId, updatedRecord);
    this.invalidatePrincipalCache(updatedRecord.id, updatedRecord.email);
    return updatedRecord ? this.sanitizeUser(updatedRecord) : this.sanitizeUser(existing);
  }

  async updateUser(
    pscId: string,
    actorUserId: string,
    targetUserId: string,
    dto: UpdatePscUserDto,
  ): Promise<PublicPscUser> {
    const existing = await this.findById(targetUserId);
    if (!existing || existing.pscId !== pscId) {
      throw new NotFoundException(
        `PSC user ${targetUserId} not found in this PSC tenant`,
      );
    }

    if (dto.isActive === false && actorUserId === targetUserId) {
      throw new BadRequestException('You cannot deactivate your own account');
    }

    if (this.prisma.isDbConnected) {
      const updated = await this.prisma.pscUser.update({
        where: { id: targetUserId },
        data: {
          ...(dto.fullName !== undefined ? { fullName: dto.fullName } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
          ...(dto.jobTitle !== undefined ? { jobTitle: dto.jobTitle } : {}),
          ...(dto.department !== undefined ? { department: dto.department } : {}),
          ...(dto.assignedSiteIds !== undefined
            ? { assignedSiteIds: dto.assignedSiteIds as any }
            : {}),
          ...(dto.estateId !== undefined ? { estateId: dto.estateId } : {}),
          ...(dto.guardId !== undefined ? { guardId: dto.guardId?.trim() || null } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      const mapped = this.mapFromDb(updated);
      this.invalidatePrincipalCache(mapped.id, mapped.email);
      if (dto.isActive === false) {
        await this.estateSyncService?.enqueueMemberSync(mapped);
      }
      return this.sanitizeUser(mapped);
    }

    const updatedRecord: PscUserRecord = {
      ...existing,
      ...(dto.fullName !== undefined ? { fullName: dto.fullName } : {}),
      ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
      ...(dto.jobTitle !== undefined ? { jobTitle: dto.jobTitle } : {}),
      ...(dto.department !== undefined ? { department: dto.department } : {}),
      ...(dto.assignedSiteIds !== undefined
        ? { assignedSiteIds: dto.assignedSiteIds }
        : {}),
      ...(dto.estateId !== undefined ? { estateId: dto.estateId } : {}),
      ...(dto.guardId !== undefined ? { guardId: dto.guardId?.trim() || undefined } : {}),
      ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      updatedAt: new Date(),
    };
    this.testMemoryUsers.set(targetUserId, updatedRecord);
    this.invalidatePrincipalCache(updatedRecord.id, updatedRecord.email);
    if (dto.isActive === false) {
      await this.estateSyncService?.enqueueMemberSync(updatedRecord);
    }
    return this.sanitizeUser(updatedRecord);
  }

  async deactivateUser(
    pscId: string,
    actorUserId: string,
    targetUserId: string,
  ): Promise<PublicPscUser> {
    return this.updateUser(pscId, actorUserId, targetUserId, {
      isActive: false,
    });
  }

  /**
   * Resolves a PSC User from a verified JWT payload.
   */
  async resolveUserFromPayload(
    payload: DecodedJwtPayload,
  ): Promise<PscUserRecord> {
    const emailClaim =
      typeof payload.email === 'string'
        ? payload.email.trim().toLowerCase()
        : undefined;
    const user = await this.resolveOrLinkPscUser(payload, emailClaim);
    if (!user.isActive) {
      throw new ForbiddenException('PSC user account is deactivated');
    }
    return user;
  }

  /**
   * Resolves any supported principal (`PSC_USER`, `PLATFORM_ADMIN`, or `ESTATE_ADMIN`)
   * in a single targeted query by routing on the Identity Service product audience
   * (`"estate"`, `"hub"`, `"psc"`) and local `ptype` claim.
   */
  async resolvePrincipalFromPayload(
    payload: DecodedJwtPayload,
    fallbackEmail?: string,
  ): Promise<CurrentUserPayload> {
    const entry = await this.resolvePrincipalEntryFromPayload(
      payload,
      fallbackEmail,
    );
    return entry.principal;
  }

  private async resolvePrincipalEntryFromPayload(
    payload: DecodedJwtPayload,
    fallbackEmail?: string,
  ): Promise<CachedPrincipalEntry> {
    const email = (
      (typeof payload.email === 'string' ? payload.email : fallbackEmail) || ''
    )
      .trim()
      .toLowerCase();

    const isEstateToken =
      payload.ptype === 'ESTATE_ADMIN' ||
      this.identityClient.hasEstateAudience(payload.aud);

    const isHubToken =
      !isEstateToken &&
      (payload.ptype === 'PLATFORM_ADMIN' ||
        this.identityClient.hasHubAudience(payload.aud));

    // Validate local token ptype invariants synchronously before cache lookup
    if (isEstateToken) {
      if (
        payload.iss === 'ddsafe-psc-local' &&
        payload.ptype !== 'ESTATE_ADMIN'
      ) {
        throw new UnauthorizedException(
          'Principal type mismatch for estate token',
        );
      }
      if (!email) {
        throw new UnauthorizedException(
          'Estate Admin identity could not be resolved',
        );
      }
    } else if (isHubToken) {
      if (
        payload.iss === 'ddsafe-psc-local' &&
        payload.ptype !== 'PLATFORM_ADMIN'
      ) {
        throw new UnauthorizedException(
          'Token principal type claim does not match Platform Admin table',
        );
      }
    } else if (
      payload.iss === 'ddsafe-psc-local' &&
      payload.ptype &&
      payload.ptype !== 'PSC_USER'
    ) {
      throw new UnauthorizedException(
        'Token principal type claim does not match PSC User table',
      );
    }

    const audGroup = isEstateToken ? 'estate' : isHubToken ? 'hub' : 'psc';
    const sub = payload.sub || '';
    const cacheKey = `${audGroup}:${sub}:${email}`;

    const loadPrincipal = async (): Promise<CachedPrincipalEntry> => {
      // 1. Estate Admin (`aud: "estate"` or `ptype: 'ESTATE_ADMIN'`) — 1 targeted query
      if (isEstateToken) {
        const estateAdmin = this.estateAdminResolver
          ? await this.estateAdminResolver.resolveByEmail(email)
          : null;
        if (estateAdmin) {
          return {
            principal: {
              id: estateAdmin.id,
              email: estateAdmin.email,
              principalType: 'ESTATE_ADMIN',
              estateId: estateAdmin.estateId,
              roles: [UserRole.ESTATE_ADMIN],
            },
            passwordChangedAt: null,
          };
        }
        const invitedEstateAdmin = await this.findByEmail(email);
        if (
          invitedEstateAdmin &&
          invitedEstateAdmin.role === UserRole.ESTATE_ADMIN
        ) {
          if (!invitedEstateAdmin.isActive) {
            throw new ForbiddenException('Estate Admin account is deactivated');
          }
          return {
            principal: {
              id: invitedEstateAdmin.id,
              email: invitedEstateAdmin.email,
              principalType: 'ESTATE_ADMIN',
              pscId: invitedEstateAdmin.pscId,
              estateId: invitedEstateAdmin.estateId,
              roles: [UserRole.ESTATE_ADMIN],
            },
            passwordChangedAt: invitedEstateAdmin.passwordChangedAt ?? null,
          };
        }
        throw new UnauthorizedException(
          'Authenticated identity is not an authorized Estate Admin',
        );
      }

      // 2. Platform Admin (`aud: "hub"` or `ptype: 'PLATFORM_ADMIN'`) — 1 targeted query
      if (isHubToken) {
        const platformAdmin = await this.resolveOrLinkPlatformAdmin(
          payload,
          email,
        );
        if (!platformAdmin) {
          throw new UnauthorizedException(
            'Authenticated identity is not a valid Platform Admin',
          );
        }
        if (!platformAdmin.isActive) {
          throw new ForbiddenException('Platform admin account is deactivated');
        }
        return {
          principal: {
            id: platformAdmin.id,
            email: platformAdmin.email,
            principalType: 'PLATFORM_ADMIN',
            roles: [UserRole.D_DEGREE_INTERNAL_ADMIN],
          },
          passwordChangedAt: platformAdmin.passwordChangedAt ?? null,
        };
      }

      // 3. PSC User (`aud: "psc"` or `ptype: 'PSC_USER'`) — 1 targeted query
      const pscUser = await this.resolveOrLinkPscUser(payload, email);
      if (!pscUser.isActive) {
        throw new ForbiddenException('PSC user account is deactivated');
      }

      if (pscUser.role === UserRole.ESTATE_ADMIN) {
        return {
          principal: {
            id: pscUser.id,
            email: pscUser.email,
            principalType: 'ESTATE_ADMIN',
            pscId: pscUser.pscId,
            estateId: pscUser.estateId,
            roles: [UserRole.ESTATE_ADMIN],
          },
          passwordChangedAt: pscUser.passwordChangedAt ?? null,
        };
      }

      return {
        principal: {
          id: pscUser.id,
          email: pscUser.email,
          principalType: 'PSC_USER',
          pscId: pscUser.pscId,
          ...(pscUser.guardId ? { guardId: pscUser.guardId } : {}),
          roles: [pscUser.role],
        },
        passwordChangedAt: pscUser.passwordChangedAt ?? null,
      };
    };

    if (this.principalCacheTtlMs <= 0) {
      return loadPrincipal();
    }

    return this.principalCache.getOrLoad(
      cacheKey,
      loadPrincipal,
      this.principalCacheTtlMs,
    );
  }

  private async resolveOrLinkPlatformAdmin(
    payload: DecodedJwtPayload,
    email?: string,
  ): Promise<PlatformAdminRecord | null> {
    const sub = payload.sub;

    if (this.prisma.isDbConnected) {
      const orConditions: Prisma.PscPlatformAdminWhereInput[] = [];
      if (sub) {
        orConditions.push({ identityId: sub }, { id: sub });
      }
      if (email) {
        orConditions.push({ email });
      }
      if (orConditions.length === 0) return null;

      const row = await this.prisma.pscPlatformAdmin.findFirst({
        where: { OR: orConditions },
      });
      if (!row) return null;

      if (sub && payload.iss !== 'ddsafe-psc-local' && !row.identityId) {
        const updated = await this.prisma.pscPlatformAdmin.update({
          where: { id: row.id },
          data: {
            identityId: sub,
            passwordHash: null,
          },
        });
        return this.mapPlatformAdminFromDb(updated);
      }

      return this.mapPlatformAdminFromDb(row);
    }

    if (this.useMemoryStore) {
      for (const admin of this.testMemoryPlatformAdmins.values()) {
        if (
          (sub && (admin.identityId === sub || admin.id === sub)) ||
          (email && admin.email.toLowerCase() === email)
        ) {
          if (sub && payload.iss !== 'ddsafe-psc-local' && !admin.identityId) {
            admin.identityId = sub;
            admin.passwordHash = undefined;
            this.testMemoryPlatformAdmins.set(admin.id, admin);
          }
          return admin;
        }
      }
    }

    return null;
  }

  private async resolveOrLinkPscUser(
    payload: DecodedJwtPayload,
    fallbackEmail?: string,
  ): Promise<PscUserRecord> {
    const sub = payload.sub;
    const email = (
      (typeof payload.email === 'string' ? payload.email : fallbackEmail) || ''
    )
      .trim()
      .toLowerCase();

    if (this.prisma.isDbConnected) {
      const orConditions: Prisma.PscUserWhereInput[] = [];
      if (sub) {
        orConditions.push({ identityId: sub }, { id: sub });
      }
      if (email) {
        orConditions.push({ email });
      }

      if (orConditions.length === 0) {
        throw new UnauthorizedException(
          'Token missing subject and email claims',
        );
      }

      const row = await this.prisma.pscUser.findFirst({
        where: { OR: orConditions },
      });

      if (!row) {
        throw new UnauthorizedException(
          'Authenticated identity is not linked to an active PSC user account',
        );
      }

      if (sub && payload.iss !== 'ddsafe-psc-local' && !row.identityId) {
        const updated = await this.prisma.pscUser.update({
          where: { id: row.id },
          data: {
            identityId: sub,
            passwordHash: null,
          },
        });
        const mapped = this.mapFromDb(updated);
        this.invalidatePrincipalCache(mapped.id, mapped.email);
        await this.estateSyncService?.enqueueMemberSync(mapped);
        return mapped;
      }

      return this.mapFromDb(row);
    }

    if (this.useMemoryStore) {
      for (const user of this.testMemoryUsers.values()) {
        if (
          (sub && (user.identityId === sub || user.id === sub)) ||
          (email && user.email.toLowerCase() === email)
        ) {
          if (sub && payload.iss !== 'ddsafe-psc-local' && !user.identityId) {
            user.identityId = sub;
            user.passwordHash = undefined;
            this.testMemoryUsers.set(user.id, user);
            await this.estateSyncService?.enqueueMemberSync(user);
          }
          return user;
        }
      }
    }

    throw new UnauthorizedException(
      'Authenticated identity is not linked to an active PSC user account',
    );
  }

  async findById(id: string): Promise<PscUserRecord | null> {
    if (this.prisma.isDbConnected) {
      const row = await this.prisma.pscUser.findUnique({ where: { id } });
      return row ? this.mapFromDb(row) : null;
    }
    if (this.useMemoryStore) {
      return this.testMemoryUsers.get(id) || null;
    }
    return null;
  }

  async findByIdentityId(identityId: string): Promise<PscUserRecord | null> {
    if (this.prisma.isDbConnected) {
      const row = await this.prisma.pscUser.findUnique({
        where: { identityId },
      });
      return row ? this.mapFromDb(row) : null;
    }

    if (this.useMemoryStore) {
      for (const user of this.testMemoryUsers.values()) {
        if (user.identityId === identityId) return user;
      }
    }
    return null;
  }

  async findByEmail(email: string): Promise<PscUserRecord | null> {
    const normalized = email.trim().toLowerCase();
    if (this.prisma.isDbConnected) {
      const row = await this.prisma.pscUser.findUnique({
        where: { email: normalized },
      });
      return row ? this.mapFromDb(row) : null;
    }

    if (this.useMemoryStore) {
      for (const user of this.testMemoryUsers.values()) {
        if (user.email.toLowerCase() === normalized) return user;
      }
    }
    return null;
  }

  async findPlatformAdminById(id: string): Promise<PlatformAdminRecord | null> {
    if (this.prisma.isDbConnected) {
      const row = await this.prisma.pscPlatformAdmin.findUnique({
        where: { id },
      });
      return row ? this.mapPlatformAdminFromDb(row) : null;
    }
    if (this.useMemoryStore) {
      return this.testMemoryPlatformAdmins.get(id) || null;
    }
    return null;
  }

  async findPlatformAdminByEmail(
    email: string,
  ): Promise<PlatformAdminRecord | null> {
    const normalized = email.trim().toLowerCase();
    if (this.prisma.isDbConnected) {
      const row = await this.prisma.pscPlatformAdmin.findUnique({
        where: { email: normalized },
      });
      return row ? this.mapPlatformAdminFromDb(row) : null;
    }
    if (this.useMemoryStore) {
      for (const admin of this.testMemoryPlatformAdmins.values()) {
        if (admin.email.toLowerCase() === normalized) return admin;
      }
    }
    return null;
  }

  private mapFromDb(row: {
    id: string;
    pscId: string;
    identityId: string | null;
    fullName: string;
    email: string;
    phone: string;
    passwordHash: string | null;
    jobTitle: string;
    role: string;
    estateId?: string | null;
    guardId?: string | null;
    assignedSiteIds?: unknown;
    department?: string | null;
    passwordChangedAt?: Date | null;
    isActive: boolean;
    termsAccepted: boolean;
    privacyPolicyAccepted: boolean;
    createdAt: Date;
    updatedAt: Date;
  }): PscUserRecord {
    return {
      id: row.id,
      pscId: row.pscId,
      identityId: row.identityId || undefined,
      fullName: row.fullName,
      email: row.email,
      phone: row.phone,
      passwordHash: row.passwordHash || undefined,
      jobTitle: row.jobTitle,
      role: row.role as UserRole,
      estateId: row.estateId || undefined,
      guardId: row.guardId || undefined,
      assignedSiteIds: Array.isArray(row.assignedSiteIds)
        ? (row.assignedSiteIds as string[])
        : undefined,
      department: row.department || undefined,
      passwordChangedAt: row.passwordChangedAt || undefined,
      isActive: row.isActive,
      termsAccepted: row.termsAccepted,
      privacyPolicyAccepted: row.privacyPolicyAccepted,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private mapPlatformAdminFromDb(row: {
    id: string;
    identityId: string | null;
    email: string;
    fullName: string;
    passwordHash: string | null;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
  }): PlatformAdminRecord {
    return {
      id: row.id,
      identityId: row.identityId || undefined,
      email: row.email,
      fullName: row.fullName,
      passwordHash: row.passwordHash || undefined,
      isActive: row.isActive,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private sanitizeUser(user: PscUserRecord): PublicPscUser {
    const { passwordHash: _omitted, ...safe } = user;
    return safe;
  }

  private sanitizePlatformAdmin(
    admin: PlatformAdminRecord,
  ): PublicPlatformAdmin {
    const { passwordHash: _omitted, ...safe } = admin;
    return {
      ...safe,
      role: UserRole.D_DEGREE_INTERNAL_ADMIN,
      principalType: 'PLATFORM_ADMIN',
    };
  }
}
