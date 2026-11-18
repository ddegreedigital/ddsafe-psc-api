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
import { Prisma } from '@prisma/client';
import * as crypto from 'crypto';
import { CurrentUserPayload } from '../../../common/decorators/current-user.decorator';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { UserRole } from '../../../common/enums/role.enum';
import {
  ALLOWED_PSC_USER_ROLES,
  ForgotPasswordDto,
  InvitePscUserDto,
  LoginDto,
  RefreshTokenDto,
  ResetPasswordDto,
  SetupPasswordDto,
  VerifyEmailDto,
} from '../dto/auth.dto';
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
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type PublicPscUser = Omit<PscUserRecord, 'passwordHash'>;
export type PublicPlatformAdmin = Omit<PlatformAdminRecord, 'passwordHash'> & {
  role: UserRole.D_DEGREE_INTERNAL_ADMIN;
  principalType: 'PLATFORM_ADMIN';
};

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly testMemoryUsers: Map<string, PscUserRecord> = new Map();
  private readonly testMemoryPlatformAdmins: Map<string, PlatformAdminRecord> =
    new Map();
  private readonly consumedRefreshTokenJtis: Set<string> = new Set();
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
  ) {
    this.isTestEnv =
      this.configService.get<string>('NODE_ENV', 'development') === 'test';
    this.seedTestMemoryUsers();
  }

  private get useMemoryStore(): boolean {
    return !this.prisma.isDbConnected;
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
    const accessToken = this.identityClient.signLocalToken(
      {
        sub: localPscUser.id,
        email: localPscUser.email,
        aud: this.identityClient.productAudience,
        ptype: 'PSC_USER',
        pscId: localPscUser.pscId,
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
        aud: this.identityClient.productAudience,
        ptype: 'PSC_USER',
        pscId: localPscUser.pscId,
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

    const user = await this.findById(currentUser.id);
    if (!user) {
      throw new NotFoundException(`PSC user ${currentUser.id} not found`);
    }

    let company: Record<string, unknown> | null = null;
    if (this.prisma.isDbConnected) {
      company = await this.prisma.pscCompany.findUnique({
        where: { id: user.pscId },
      });
    }

    return {
      user: this.sanitizeUser(user),
      company,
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
   * Invites an additional PSC team member (e.g. SUPREME_GUARD, PSC_ADMIN, PSC_BILLING_ADMIN):
   * validates role & cross-table email uniqueness, persists to DB, then triggers onboarding.
   */
  async inviteUser(pscId: string, dto: InvitePscUserDto) {
    if (
      !(ALLOWED_PSC_USER_ROLES as readonly string[]).includes(dto.role)
    ) {
      throw new BadRequestException(
        'role must be one of PSC_SUPER_ADMIN, SUPREME_GUARD, PSC_ADMIN, PSC_BILLING_ADMIN',
      );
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
            role: dto.role,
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

    return this.triggerOnboardingAfterCommit(id, email);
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
    const email = (
      (typeof payload.email === 'string' ? payload.email : fallbackEmail) || ''
    )
      .trim()
      .toLowerCase();

    const isEstateToken =
      payload.ptype === 'ESTATE_ADMIN' ||
      this.identityClient.hasEstateAudience(payload.aud);

    // 1. Estate Admin (`aud: "estate"` or `ptype: 'ESTATE_ADMIN'`) — 1 targeted query
    if (isEstateToken) {
      if (
        payload.iss === 'ddsafe-psc-local' &&
        payload.ptype !== 'ESTATE_ADMIN'
      ) {
        throw new UnauthorizedException(
          'Principal type mismatch for estate token',
        );
      }
      if (!email || !this.estateAdminResolver) {
        throw new UnauthorizedException(
          'Estate Admin identity could not be resolved',
        );
      }
      const estateAdmin = await this.estateAdminResolver.resolveByEmail(email);
      if (!estateAdmin) {
        throw new UnauthorizedException(
          'Authenticated identity is not an authorized Estate Admin',
        );
      }
      return {
        id: estateAdmin.id,
        email: estateAdmin.email,
        principalType: 'ESTATE_ADMIN',
        estateId: estateAdmin.estateId,
        roles: [UserRole.ESTATE_ADMIN],
      };
    }

    const isHubToken =
      payload.ptype === 'PLATFORM_ADMIN' ||
      this.identityClient.hasHubAudience(payload.aud);

    // 2. Platform Admin (`aud: "hub"` or `ptype: 'PLATFORM_ADMIN'`) — 1 targeted query
    if (isHubToken) {
      if (
        payload.iss === 'ddsafe-psc-local' &&
        payload.ptype !== 'PLATFORM_ADMIN'
      ) {
        throw new UnauthorizedException(
          'Token principal type claim does not match Platform Admin table',
        );
      }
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
        id: platformAdmin.id,
        email: platformAdmin.email,
        principalType: 'PLATFORM_ADMIN',
        roles: [UserRole.D_DEGREE_INTERNAL_ADMIN],
      };
    }

    // 3. PSC User (`aud: "psc"` or `ptype: 'PSC_USER'`) — 1 targeted query
    if (
      payload.iss === 'ddsafe-psc-local' &&
      payload.ptype &&
      payload.ptype !== 'PSC_USER'
    ) {
      throw new UnauthorizedException(
        'Token principal type claim does not match PSC User table',
      );
    }

    const pscUser = await this.resolveOrLinkPscUser(payload, email);
    if (!pscUser.isActive) {
      throw new ForbiddenException('PSC user account is deactivated');
    }

    return {
      id: pscUser.id,
      email: pscUser.email,
      principalType: 'PSC_USER',
      pscId: pscUser.pscId,
      roles: [pscUser.role],
    };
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
