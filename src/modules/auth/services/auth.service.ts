import {
  BadGatewayException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { UserRole } from '../../../common/enums/role.enum';
import {
  ForgotPasswordDto,
  InvitePscUserDto,
  LoginDto,
  RefreshTokenDto,
  ResetPasswordDto,
  SetupPasswordDto,
  VerifyEmailDto,
} from '../dto/auth.dto';
import {
  DecodedJwtPayload,
  IdentityClientService,
  OnboardingRequestResult,
} from './identity-client.service';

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

export type PublicPscUser = Omit<PscUserRecord, 'passwordHash'>;

@Injectable()
export class AuthService {
  /**
   * In-memory store is ONLY populated in isolated unit tests (`NODE_ENV === 'test'`)
   * when PostgreSQL is disconnected. In staging/production, PostgreSQL is the sole
   * source of truth.
   */
  private readonly testMemoryUsers: Map<string, PscUserRecord> = new Map();
  private readonly consumedRefreshTokenJtis: Set<string> = new Set();
  private readonly isTestEnv: boolean;

  constructor(
    private readonly prisma: PrismaService,
    private readonly identityClient: IdentityClientService,
    private readonly configService: ConfigService,
  ) {
    this.isTestEnv =
      this.configService.get<string>('NODE_ENV', 'development') === 'test';
    if (this.isTestEnv) {
      this.seedTestMemoryUsers();
    }
  }

  private get useMemoryStore(): boolean {
    return this.isTestEnv && !this.prisma.isDbConnected;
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

    this.testMemoryUsers.set(superAdmin.id, superAdmin);
    this.testMemoryUsers.set(supremeGuard.id, supremeGuard);
  }

  /**
   * Authenticates a PSC user via DDSafe Identity Service (`product: "psc"`),
   * or falls back to local staging credentials strictly when:
   * 1. `AUTH_LOCAL_FALLBACK_ENABLED=true` and `NODE_ENV !== 'production'`
   * 2. The user has not yet been linked to an Identity Service `identityId`
   * 3. The Identity Service did not reject with 429 Too Many Requests
   */
  async login(dto: LoginDto) {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const localUser = await this.findByEmail(normalizedEmail);

    const shouldTryIdentityServiceFirst =
      this.identityClient.hasServiceCredentials ||
      !this.identityClient.isLocalFallbackAllowed ||
      !localUser ||
      Boolean(localUser.identityId) ||
      !localUser.passwordHash;

    // 1. Attempt live DDSafe Identity Service login when service credentials are active
    // or when the account is linked/managed by the Identity Service
    if (shouldTryIdentityServiceFirst) {
      try {
        const tokens = await this.identityClient.login(
          normalizedEmail,
          dto.password,
        );
        const payload = await this.identityClient.verifyToken(
          tokens.accessToken,
          'access',
        );
        const user = await this.resolveOrLinkUser(payload, normalizedEmail);

        if (!user.isActive) {
          throw new ForbiddenException('PSC user account is deactivated');
        }

        return {
          ...tokens,
          authProvider: 'ddsafe-identity-service',
          user: this.sanitizeUser(user),
        };
      } catch (identityErr) {
        if (identityErr instanceof ForbiddenException) {
          throw identityErr;
        }

        // Never bypass Identity Service rate limiting (429) or non-auth errors when credentials are live
        if (
          identityErr instanceof HttpException &&
          identityErr.getStatus() === 429
        ) {
          throw identityErr;
        }

        const canAttemptFallback =
          this.identityClient.isLocalFallbackAllowed &&
          (identityErr instanceof UnauthorizedException ||
            (identityErr instanceof BadGatewayException &&
              !this.identityClient.hasServiceCredentials));

        if (!canAttemptFallback) {
          throw identityErr;
        }
      }
    }

    // 2. Local staging fallback ONLY for accounts not yet linked to Identity Service (`!identityId`)
    if (
      !localUser ||
      localUser.identityId ||
      !this.identityClient.verifyPassword(
        dto.password,
        localUser.passwordHash,
      )
    ) {
      throw new UnauthorizedException('Invalid email or password');
    }

    // Check isActive only AFTER verifying the password to prevent user enumeration
    if (!localUser.isActive) {
      throw new ForbiddenException('PSC user account is deactivated');
    }

    const expiresIn = 3600; // 1h access token
    const accessToken = this.identityClient.signLocalToken(
      {
        sub: localUser.id,
        email: localUser.email,
        pscId: localUser.pscId,
        role: localUser.role,
        roles: [localUser.role],
        type: 'access',
      },
      expiresIn,
    );
    const refreshToken = this.identityClient.signLocalToken(
      {
        sub: localUser.id,
        email: localUser.email,
        pscId: localUser.pscId,
        role: localUser.role,
        roles: [localUser.role],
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
      user: this.sanitizeUser(localUser),
    };
  }

  /**
   * Rotates a refresh token via DDSafe Identity Service, or rotates a single-use
   * local HS256 refresh token when local staging fallback is enabled.
   */
  async refresh(dto: RefreshTokenDto) {
    if (this.identityClient.isLocalHs256Token(dto.refreshToken)) {
      const payload = await this.identityClient.verifyToken(
        dto.refreshToken,
        'refresh',
      );
      if (!payload.jti || this.consumedRefreshTokenJtis.has(payload.jti)) {
        throw new UnauthorizedException(
          'Refresh token has already been used or revoked',
        );
      }

      // Single-use rotation: mark this refresh token JTI as consumed
      this.consumedRefreshTokenJtis.add(payload.jti);

      const user = await this.resolveUserFromPayload(payload);
      const expiresIn = 3600;
      const accessToken = this.identityClient.signLocalToken(
        {
          sub: user.id,
          email: user.email,
          pscId: user.pscId,
          role: user.role,
          roles: [user.role],
          type: 'access',
        },
        expiresIn,
      );
      const refreshToken = this.identityClient.signLocalToken(
        {
          sub: user.id,
          email: user.email,
          pscId: user.pscId,
          role: user.role,
          roles: [user.role],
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

  async getProfile(userId: string) {
    const user = await this.findById(userId);
    if (!user) {
      throw new NotFoundException(`PSC user ${userId} not found`);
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
   * Creates the initial PSC_SUPER_ADMIN user during PSC registration
   * and triggers DDSafe Identity Service onboarding.
   */
  async registerInitialAdmin(
    params: {
      pscId: string;
      fullName: string;
      email: string;
      phone: string;
      jobTitle: string;
      password: string;
      termsAccepted: boolean;
      privacyPolicyAccepted: boolean;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<{
    user: PublicPscUser;
    onboarding: OnboardingRequestResult;
  }> {
    const email = params.email.trim().toLowerCase();
    const existing = await this.findByEmail(email);
    if (existing) {
      throw new ConflictException(
        `A PSC user with email ${email} already exists`,
      );
    }

    const onboarding = await this.identityClient.createOnboardingRequest(
      email,
      `psc-reg-${params.pscId}`,
    );

    const passwordHash = onboarding.identityId
      ? undefined
      : this.identityClient.hashPassword(params.password);
    const id = `user-${Date.now()}`;
    const record: PscUserRecord = {
      id,
      pscId: params.pscId,
      identityId: onboarding.identityId,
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
            identityId: record.identityId ?? null,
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
        const mapped = this.mapFromDb(created);
        return {
          user: this.sanitizeUser(mapped),
          onboarding,
        };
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

    return {
      user: this.sanitizeUser(record),
      onboarding,
    };
  }

  /**
   * Invites an additional PSC team member (e.g. SUPREME_GUARD, PSC_ADMIN, PSC_BILLING_ADMIN)
   * and triggers DDSafe Identity Service onboarding.
   */
  async inviteUser(pscId: string, dto: InvitePscUserDto) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.findByEmail(email);
    if (existing) {
      throw new ConflictException(
        `A PSC user with email ${email} already exists`,
      );
    }

    const onboarding = await this.identityClient.createOnboardingRequest(
      email,
      `psc-invite-${pscId}-${Date.now()}`,
    );

    const passwordHash =
      !onboarding.identityId && dto.password
        ? this.identityClient.hashPassword(dto.password)
        : undefined;

    const id = `user-${Date.now()}`;
    const record: PscUserRecord = {
      id,
      pscId,
      identityId: onboarding.identityId,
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
        const created = await this.prisma.pscUser.create({
          data: {
            id,
            pscId,
            identityId: record.identityId ?? null,
            fullName: record.fullName,
            email: record.email,
            phone: record.phone,
            passwordHash: record.passwordHash ?? null,
            jobTitle: record.jobTitle,
            role: dto.role as
              | 'PSC_SUPER_ADMIN'
              | 'SUPREME_GUARD'
              | 'PSC_ADMIN'
              | 'PSC_BILLING_ADMIN',
            isActive: true,
            termsAccepted: true,
            privacyPolicyAccepted: true,
          },
        });
        const mapped = this.mapFromDb(created);
        return {
          user: this.sanitizeUser(mapped),
          onboarding,
        };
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

    return {
      user: this.sanitizeUser(record),
      onboarding,
    };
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

  async resolveUserFromPayload(
    payload: DecodedJwtPayload,
  ): Promise<PscUserRecord> {
    const emailClaim =
      typeof payload.email === 'string'
        ? payload.email.trim().toLowerCase()
        : undefined;
    const user = await this.resolveOrLinkUser(payload, emailClaim);
    if (!user.isActive) {
      throw new ForbiddenException('PSC user account is deactivated');
    }
    return user;
  }

  /**
   * Resolves a PSC user in a single database query and links `identityId`
   * (clearing any temporary staging `passwordHash`) on first Identity Service login.
   */
  private async resolveOrLinkUser(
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
        throw new UnauthorizedException('Token missing subject and email claims');
      }

      const row = await this.prisma.pscUser.findFirst({
        where: { OR: orConditions },
      });

      if (!row) {
        throw new UnauthorizedException(
          'Authenticated identity is not linked to an active PSC user account',
        );
      }

      // Auto-link identityId and retire local staging passwordHash on first Identity Service login
      if (sub && payload.iss !== 'ddsafe-psc-local' && !row.identityId) {
        const updated = await this.prisma.pscUser.update({
          where: { id: row.id },
          data: {
            identityId: sub,
            passwordHash: null,
          },
        });
        return this.mapFromDb(updated);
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

  private sanitizeUser(user: PscUserRecord): PublicPscUser {
    const { passwordHash: _omitted, ...safe } = user;
    return safe;
  }
}
