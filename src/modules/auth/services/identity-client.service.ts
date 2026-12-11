import {
  BadGatewayException,
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { PrincipalType } from '../../../common/decorators/current-user.decorator';
import {
  ResetPasswordDto,
  SetupPasswordDto,
  VerifyEmailDto,
} from '../dto/auth.dto';

export type IdentityProductAudience = 'psc' | 'estate' | 'hub';

export interface IdentityTokenResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  refreshToken: string;
}

export interface OnboardingRequestResult {
  requestId: string;
  state:
    | 'identity_created'
    | 'authentication_required'
    | 'local_fallback'
    | 'failed_retryable';
  identityId?: string;
  emailVerification?: 'pending' | 'pending_service_credentials';
}

export interface DecodedJwtPayload {
  sub: string;
  jti?: string;
  email?: string;
  ptype?: PrincipalType;
  pscId?: string;
  estateId?: string;
  role?: string;
  roles?: string[];
  aud?: string | string[];
  iss?: string;
  exp?: number;
  nbf?: number;
  iat?: number;
  type?: 'access' | 'refresh';
  [key: string]: unknown;
}

interface JwkKey extends crypto.JsonWebKey {
  kid?: string;
  alg?: string;
  use?: string;
}

const WEAK_PLACEHOLDER_SECRETS = new Set([
  'super-secret-psc-jwt-key-change-in-production',
  'replace-with-at-least-32-bytes-of-cryptographic-random-entropy',
  'changeme',
  'secret',
]);

@Injectable()
export class IdentityClientService {
  private readonly logger = new Logger(IdentityClientService.name);
  private readonly baseUrl: string;
  private readonly jwksUri: string;
  readonly productAudience: string;
  readonly estateAudience = 'estate';
  readonly hubAudience = 'hub';
  private readonly expectedIssuer?: string;
  private readonly serviceClientId?: string;
  private readonly serviceClientSecret?: string;
  private readonly jwtSecret: string;
  private readonly nodeEnv: string;
  private readonly localFallbackEnabled: boolean;
  private readonly requestTimeoutMs: number;
  private readonly clockSkewSeconds = 30;
  private readonly passwordPepper?: string;
  private readonly maxConcurrentKdf = 16;
  private activeKdfCount = 0;
  private readonly kdfWaitQueue: Array<() => void> = [];

  private jwksCache: { keys: JwkKey[]; fetchedAt: number } | null = null;
  private jwksPublicKeyCache: {
    fetchedAt: number;
    keys: Map<string, crypto.KeyObject>;
  } | null = null;
  private jwksRefreshPromise: Promise<void> | null = null;
  private readonly jwksCacheTtlMs = 15 * 60 * 1000; // 15 minutes

  constructor(private readonly configService: ConfigService) {
    this.nodeEnv = this.configService.get<string>('NODE_ENV', 'development');
    this.passwordPepper =
      this.configService.get<string>('PASSWORD_PEPPER')?.trim() || undefined;
    this.baseUrl = this.configService
      .get<string>(
        'IDENTITY_SERVICE_URL',
        'https://ddsafe-identity-service.onrender.com',
      )
      .replace(/\/+$/, '');
    this.jwksUri = this.configService.get<string>(
      'IDENTITY_JWKS_URI',
      `${this.baseUrl}/v1/.well-known/jwks.json`,
    );
    this.productAudience = this.configService.get<string>(
      'IDENTITY_PRODUCT_AUDIENCE',
      'psc',
    );

    this.expectedIssuer = this.configService.get<string>('IDENTITY_ISSUER');
    this.serviceClientId = this.configService.get<string>(
      'IDENTITY_SERVICE_CLIENT_ID',
    );
    this.serviceClientSecret = this.configService.get<string>(
      'IDENTITY_SERVICE_CLIENT_SECRET',
    );
    this.requestTimeoutMs = Number(
      this.configService.get<number>('IDENTITY_REQUEST_TIMEOUT_MS', 15000),
    );

    const rawFallbackFlag = this.configService.get<string>(
      'AUTH_LOCAL_FALLBACK_ENABLED',
      this.nodeEnv === 'production' ? 'false' : 'true',
    );
    this.localFallbackEnabled =
      this.nodeEnv !== 'production' && rawFallbackFlag === 'true';

    const configuredSecret =
      this.configService.get<string>('JWT_SECRET')?.trim() || '';

    if (
      this.nodeEnv === 'production' ||
      (this.localFallbackEnabled && this.nodeEnv !== 'test')
    ) {
      if (
        configuredSecret.length < 32 ||
        WEAK_PLACEHOLDER_SECRETS.has(configuredSecret)
      ) {
        throw new Error(
          'SECURITY ERROR: JWT_SECRET must be at least 32 characters long and must not use a placeholder value.',
        );
      }
    }

    this.jwtSecret =
      configuredSecret || 'test-only-ephemeral-secret-not-for-staging-or-prod';
  }

  get hasServiceCredentials(): boolean {
    return Boolean(
      this.serviceClientId &&
        this.serviceClientId.trim().length > 0 &&
        this.serviceClientSecret &&
        this.serviceClientSecret.trim().length > 0,
    );
  }

  get isLocalFallbackAllowed(): boolean {
    return this.localFallbackEnabled;
  }

  get allowedGuardAudiences(): string[] {
    return [this.productAudience, this.estateAudience, this.hubAudience];
  }

  hasPscAudience(aud: string | string[] | undefined): boolean {
    if (!aud) return false;
    return Array.isArray(aud)
      ? aud.includes(this.productAudience)
      : aud === this.productAudience;
  }

  hasEstateAudience(aud: string | string[] | undefined): boolean {
    if (!aud) return false;
    return Array.isArray(aud)
      ? aud.includes(this.estateAudience)
      : aud === this.estateAudience;
  }

  hasHubAudience(aud: string | string[] | undefined): boolean {
    if (!aud) return false;
    return Array.isArray(aud)
      ? aud.includes(this.hubAudience)
      : aud === this.hubAudience;
  }

  /**
   * Step 1 of DDSafe Identity Service onboarding:
   * POST /v1/service/onboarding-requests
   */
  async createOnboardingRequest(
    email: string,
    idempotencyKey?: string,
  ): Promise<OnboardingRequestResult> {
    const key =
      idempotencyKey ||
      `psc-onboard-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;

    if (!this.hasServiceCredentials) {
      if (!this.isLocalFallbackAllowed) {
        throw new BadGatewayException(
          'DDSafe Identity Service client credentials (IDENTITY_SERVICE_CLIENT_ID / SECRET) are required in this environment',
        );
      }
      this.logger.log(
        `IDENTITY_SERVICE_CLIENT_ID / SECRET not configured — deferring remote onboarding for ${email} (staging fallback active)`,
      );
      return {
        requestId: key,
        state: 'local_fallback',
        emailVerification: 'pending_service_credentials',
      };
    }

    const res = await this.forwardRequest('/v1/service/onboarding-requests', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': key,
        'X-Service-Client-Id': this.serviceClientId!,
        'X-Service-Client-Secret': this.serviceClientSecret!,
      },
      body: JSON.stringify({ email: email.toLowerCase() }),
    });

    return (await res.json()) as OnboardingRequestResult;
  }

  /**
   * Step 2 of DDSafe Identity Service onboarding:
   * POST /v1/email/verification/complete
   */
  async completeEmailVerification(
    dto: VerifyEmailDto,
  ): Promise<{ status: 'verified'; passwordSetupToken: string }> {
    const res = await this.forwardRequest('/v1/email/verification/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: dto.email.toLowerCase(),
        code: dto.code,
      }),
    });

    return (await res.json()) as {
      status: 'verified';
      passwordSetupToken: string;
    };
  }

  /**
   * Step 3 of DDSafe Identity Service onboarding:
   * POST /v1/auth/password/setup
   */
  async setupPassword(dto: SetupPasswordDto): Promise<{ status: string }> {
    await this.forwardRequest('/v1/auth/password/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: dto.token,
        password: dto.password,
      }),
    });

    return { status: 'password_set' };
  }

  /**
   * Authenticate with DDSafe Identity Service:
   * POST /v1/auth/login with { email, password, product }
   */
  async login(
    email: string,
    password: string,
    product: string = this.productAudience,
  ): Promise<IdentityTokenResponse> {
    const res = await this.forwardRequest('/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: email.toLowerCase(),
        password,
        product,
      }),
    });

    return (await res.json()) as IdentityTokenResponse;
  }

  /**
   * Rotate refresh token via DDSafe Identity Service:
   * POST /v1/auth/refresh
   */
  async refresh(refreshToken: string): Promise<IdentityTokenResponse> {
    const res = await this.forwardRequest('/v1/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });

    return (await res.json()) as IdentityTokenResponse;
  }

  /**
   * Request password reset email:
   * POST /v1/auth/password/forgot
   */
  async forgotPassword(email: string): Promise<{ status: 'accepted' }> {
    const res = await this.forwardRequest('/v1/auth/password/forgot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.toLowerCase() }),
    });

    return (await res.json()) as { status: 'accepted' };
  }

  /**
   * Complete password reset:
   * POST /v1/auth/password/reset
   */
  async resetPassword(dto: ResetPasswordDto): Promise<{ status: string }> {
    await this.forwardRequest('/v1/auth/password/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: dto.token,
        password: dto.password,
      }),
    });

    return { status: 'password_reset' };
  }

  /**
   * Inspects the JWT header without verifying to check if a token is a local HS256 token.
   */
  isLocalHs256Token(token: string): boolean {
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    try {
      const header = JSON.parse(
        Buffer.from(parts[0], 'base64url').toString('utf8'),
      ) as { alg?: string };
      return header.alg === 'HS256';
    } catch {
      return false;
    }
  }

  /**
   * Verifies either an RS256 token issued by DDSafe Identity Service (via JWKS)
   * or a local HS256 token (only when local fallback is enabled in non-production),
   * including strict validation of exp, nbf, aud, iss, and token type.
   */
  async verifyToken(
    token: string,
    expectedType: 'access' | 'refresh' = 'access',
    allowedAudiences: string[] = [this.productAudience],
  ): Promise<DecodedJwtPayload> {
    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new UnauthorizedException('Malformed JWT token');
    }

    const [headerB64, payloadB64, signatureB64] = parts;
    let header: { alg?: string; kid?: string };
    let payload: DecodedJwtPayload;

    try {
      header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
      payload = JSON.parse(
        Buffer.from(payloadB64, 'base64url').toString('utf8'),
      );
    } catch {
      throw new UnauthorizedException('Invalid JWT encoding');
    }

    const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'utf8');

    // 1. Verify cryptographic signature first
    if (header.alg === 'RS256') {
      const publicKey = await this.getSigningPublicKey(header.kid);
      const signature = Buffer.from(signatureB64, 'base64url');
      const isValid = crypto.verify(
        'RSA-SHA256',
        signingInput,
        publicKey,
        signature,
      );
      if (!isValid) {
        throw new UnauthorizedException(
          'Invalid Identity Service token signature',
        );
      }

      if (this.expectedIssuer && payload.iss !== this.expectedIssuer) {
        throw new UnauthorizedException(
          `Invalid token issuer: expected "${this.expectedIssuer}"`,
        );
      }
    } else if (header.alg === 'HS256') {
      if (!this.isLocalFallbackAllowed) {
        throw new UnauthorizedException(
          'Local HS256 tokens are not permitted in this environment',
        );
      }
      const expectedSig = crypto
        .createHmac('sha256', this.jwtSecret)
        .update(signingInput)
        .digest();
      const actualSig = Buffer.from(signatureB64, 'base64url');
      if (
        expectedSig.length !== actualSig.length ||
        !crypto.timingSafeEqual(expectedSig, actualSig)
      ) {
        throw new UnauthorizedException('Invalid token signature');
      }
      if (payload.iss !== 'ddsafe-psc-local') {
        throw new UnauthorizedException('Invalid local token issuer');
      }
    } else {
      throw new UnauthorizedException(
        `Unsupported JWT algorithm: ${header.alg}`,
      );
    }

    // 2. Require and validate exp and nbf claims (with 30s clock skew tolerance)
    if (typeof payload.exp !== 'number') {
      throw new UnauthorizedException('Token missing required exp claim');
    }
    const nowSeconds = Math.floor(Date.now() / 1000);
    if (payload.exp + this.clockSkewSeconds < nowSeconds) {
      throw new UnauthorizedException('Token has expired');
    }
    if (
      typeof payload.nbf === 'number' &&
      payload.nbf - this.clockSkewSeconds > nowSeconds
    ) {
      throw new UnauthorizedException('Token is not yet valid (nbf)');
    }

    // 3. Validate product audience (`aud` must match one of allowedAudiences)
    const aud = payload.aud;
    const tokenAudiences = Array.isArray(aud) ? aud : aud ? [aud] : [];
    const hasValidAudience = tokenAudiences.some((a) =>
      allowedAudiences.includes(a),
    );
    if (!hasValidAudience) {
      throw new UnauthorizedException(
        `Invalid token audience: expected "${allowedAudiences.join('" or "')}"`,
      );
    }

    // 4. Validate token type (prevent using refresh token as access token or vice versa)
    if (expectedType === 'access' && payload.type === 'refresh') {
      throw new UnauthorizedException(
        'Refresh token cannot be used as an access token',
      );
    }
    if (expectedType === 'refresh' && payload.type !== 'refresh') {
      throw new UnauthorizedException(
        'Access token cannot be used as a refresh token',
      );
    }

    return payload;
  }

  /**
   * Signs a local HS256 token for staging fallback when Identity Service
   * client credentials are not yet active.
   */
  signLocalToken(
    claims: Omit<DecodedJwtPayload, 'iat' | 'exp'>,
    expiresInSeconds = 3600,
  ): string {
    if (!this.isLocalFallbackAllowed) {
      throw new UnauthorizedException(
        'Local token signing is disabled in this environment',
      );
    }
    const now = Math.floor(Date.now() / 1000);
    const header = Buffer.from(
      JSON.stringify({ alg: 'HS256', typ: 'JWT' }),
    ).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        jti: crypto.randomUUID(),
        aud: this.productAudience,
        ...claims,
        iss: 'ddsafe-psc-local',
        iat: now,
        exp: now + expiresInSeconds,
      }),
    ).toString('base64url');
    const signature = crypto
      .createHmac('sha256', this.jwtSecret)
      .update(`${header}.${payload}`)
      .digest('base64url');
    return `${header}.${payload}.${signature}`;
  }

  private async withKdfSlot<T>(task: () => Promise<T>): Promise<T> {
    while (this.activeKdfCount >= this.maxConcurrentKdf) {
      await new Promise<void>((resolve) => {
        this.kdfWaitQueue.push(resolve);
      });
    }
    this.activeKdfCount += 1;
    try {
      return await task();
    } finally {
      this.activeKdfCount -= 1;
      this.kdfWaitQueue.shift()?.();
    }
  }

  private applyPepper(password: string, usePepper = true): string {
    if (usePepper && this.passwordPepper) {
      return crypto
        .createHmac('sha256', this.passwordPepper)
        .update(password, 'utf8')
        .digest('hex');
    }
    return password;
  }

  private scryptAsync(
    secret: string,
    salt: string,
    keylen: number,
    options?: crypto.ScryptOptions,
  ): Promise<Buffer> {
    return this.withKdfSlot(
      () =>
        new Promise<Buffer>((resolve, reject) => {
          crypto.scrypt(secret, salt, keylen, options ?? {}, (err, derivedKey) => {
            if (err) {
              reject(err);
              return;
            }
            resolve(derivedKey);
          });
        }),
    );
  }

  private parseStoredScryptHash(storedHash?: string | null):
    | {
        kind: 'param';
        N: number;
        r: number;
        p: number;
        salt: string;
        expected: Buffer;
      }
    | {
        kind: 'legacy';
        salt: string;
        expected: Buffer;
      }
    | null {
    if (!storedHash || !storedHash.startsWith('scrypt$')) return null;

    const parts = storedHash.split('$');
    if (parts.length === 6) {
      const N = Number(parts[1]);
      const r = Number(parts[2]);
      const p = Number(parts[3]);
      const salt = parts[4];
      const hash = parts[5];

      if (
        !Number.isInteger(N) ||
        !Number.isInteger(r) ||
        !Number.isInteger(p) ||
        N < 2 ||
        N > 1048576 ||
        (N & (N - 1)) !== 0 ||
        r < 1 ||
        r > 64 ||
        p < 1 ||
        p > 16 ||
        128 * N * r + 128 * r * p > 64 * 1024 * 1024 ||
        !salt ||
        !hash
      ) {
        return null;
      }

      const expected = Buffer.from(hash, 'hex');
      if (expected.length === 0) return null;

      return { kind: 'param', N, r, p, salt, expected };
    }

    if (parts.length === 3) {
      const [, salt, hash] = parts;
      if (!salt || !hash) return null;
      const expected = Buffer.from(hash, 'hex');
      if (expected.length === 0) return null;

      return { kind: 'legacy', salt, expected };
    }

    return null;
  }

  /**
   * Hashes a password with OWASP-grade scrypt parameters (N=32768, r=8, p=1).
   */
  hashPassword(password: string): string {
    const N = 32768;
    const r = 8;
    const p = 1;
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto
      .scryptSync(this.applyPepper(password), salt, 64, {
        N,
        r,
        p,
        maxmem: 64 * 1024 * 1024,
      })
      .toString('hex');
    return `scrypt$${N}$${r}$${p}$${salt}$${derived}`;
  }

  /**
   * Non-blocking OWASP-grade scrypt password hashing (N=32768, r=8, p=1)
   * with optional HMAC-SHA256 pepper and bounded KDF concurrency.
   */
  async hashPasswordAsync(password: string): Promise<string> {
    const N = 32768;
    const r = 8;
    const p = 1;
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = await this.scryptAsync(
      this.applyPepper(password),
      salt,
      64,
      {
        N,
        r,
        p,
        maxmem: 64 * 1024 * 1024,
      },
    );
    return `scrypt$${N}$${r}$${p}$${salt}$${derived.toString('hex')}`;
  }

  /**
   * Constant-time password verification supporting parameterized scrypt hashes.
   */
  verifyPassword(password: string, storedHash?: string | null): boolean {
    const parsed = this.parseStoredScryptHash(storedHash);
    if (!parsed) return false;

    const verifyCandidate = (secret: string): boolean => {
      const derived =
        parsed.kind === 'param'
          ? crypto.scryptSync(secret, parsed.salt, 64, {
              N: parsed.N,
              r: parsed.r,
              p: parsed.p,
              maxmem: 64 * 1024 * 1024,
            })
          : crypto.scryptSync(secret, parsed.salt, 64);

      return (
        derived.length === parsed.expected.length &&
        crypto.timingSafeEqual(derived, parsed.expected)
      );
    };

    if (verifyCandidate(this.applyPepper(password, true))) {
      return true;
    }

    if (this.passwordPepper) {
      return verifyCandidate(this.applyPepper(password, false));
    }

    return false;
  }

  /**
   * Non-blocking constant-time password verification supporting both 6-part
   * parameterized scrypt hashes and legacy 3-part hashes, with transparent
   * fallback for pre-pepper hashes when PASSWORD_PEPPER is configured.
   */
  async verifyPasswordAsync(
    password: string,
    storedHash?: string | null,
  ): Promise<boolean> {
    const parsed = this.parseStoredScryptHash(storedHash);
    if (!parsed) return false;

    const verifyCandidate = async (secret: string): Promise<boolean> => {
      const derived =
        parsed.kind === 'param'
          ? await this.scryptAsync(secret, parsed.salt, 64, {
              N: parsed.N,
              r: parsed.r,
              p: parsed.p,
              maxmem: 64 * 1024 * 1024,
            })
          : await this.scryptAsync(secret, parsed.salt, 64);

      return (
        derived.length === parsed.expected.length &&
        crypto.timingSafeEqual(derived, parsed.expected)
      );
    };

    if (await verifyCandidate(this.applyPepper(password, true))) {
      return true;
    }

    if (this.passwordPepper) {
      return verifyCandidate(this.applyPepper(password, false));
    }

    return false;
  }

  private async getSigningPublicKey(kid?: string): Promise<crypto.KeyObject> {
    const jwk = await this.getSigningKey(kid);
    const cacheStamp = this.jwksCache?.fetchedAt ?? 0;
    const cacheKey = jwk.kid || kid || '__default__';

    if (
      !this.jwksPublicKeyCache ||
      this.jwksPublicKeyCache.fetchedAt !== cacheStamp
    ) {
      this.jwksPublicKeyCache = {
        fetchedAt: cacheStamp,
        keys: new Map(),
      };
    }

    let publicKey = this.jwksPublicKeyCache.keys.get(cacheKey);
    if (!publicKey) {
      publicKey = crypto.createPublicKey({
        key: jwk,
        format: 'jwk',
      });
      this.jwksPublicKeyCache.keys.set(cacheKey, publicKey);
    }

    return publicKey;
  }

  private async getSigningKey(kid?: string): Promise<JwkKey> {
    const now = Date.now();
    if (!this.jwksCache || now - this.jwksCache.fetchedAt > this.jwksCacheTtlMs) {
      await this.refreshJwks();
    }

    let match = this.jwksCache?.keys.find((k) => !kid || k.kid === kid);
    if (!match) {
      await this.refreshJwks();
      match = this.jwksCache?.keys.find((k) => !kid || k.kid === kid);
    }

    if (!match) {
      throw new UnauthorizedException(
        `No matching JWK found in Identity Service JWKS for kid=${kid || 'default'}`,
      );
    }

    return match;
  }

  private async refreshJwks(): Promise<void> {
    if (this.jwksRefreshPromise) {
      return this.jwksRefreshPromise;
    }

    this.jwksRefreshPromise = (async () => {
      try {
        const response = await fetch(this.jwksUri, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(this.requestTimeoutMs),
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const body = (await response.json()) as { keys?: JwkKey[] };
        if (!body.keys || !Array.isArray(body.keys) || body.keys.length === 0) {
          throw new Error('JWKS response contained no keys');
        }
        this.jwksCache = {
          keys: body.keys,
          fetchedAt: Date.now(),
        };
        this.jwksPublicKeyCache = null;
      } catch (err) {
        throw new BadGatewayException(
          `Failed to fetch JWKS from DDSafe Identity Service (${this.jwksUri}): ${(err as Error).message}`,
        );
      } finally {
        this.jwksRefreshPromise = null;
      }
    })();

    return this.jwksRefreshPromise;
  }

  private async forwardRequest(
    path: string,
    init: RequestInit,
  ): Promise<Response> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        signal: AbortSignal.timeout(this.requestTimeoutMs),
      });
    } catch (err) {
      throw new BadGatewayException(
        `Unable to reach DDSafe Identity Service at ${this.baseUrl}${path}: ${(err as Error).message}`,
      );
    }

    if (!response.ok) {
      let errorBody: { error?: string; message?: string } = {};
      try {
        errorBody = (await response.json()) as {
          error?: string;
          message?: string;
        };
      } catch {
        // Ignore non-JSON error body
      }
      const message =
        errorBody.message ||
        errorBody.error ||
        `Identity Service request failed with status ${response.status}`;

      if (response.status === 400) {
        throw new BadRequestException(message);
      }
      if (response.status === 401) {
        throw new UnauthorizedException(message);
      }
      throw new HttpException(message, response.status);
    }

    return response;
  }
}
