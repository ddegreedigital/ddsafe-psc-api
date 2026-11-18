import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import {
  QoreIdCacCompanyDetails,
  QoreIdCacVerificationParams,
  QoreIdCacVerificationRecord,
  QoreIdVerificationTier,
  QoreIdWebhookEvent,
} from '../interfaces/qoreid.interface';

const CORPORATE_SUFFIX_TOKENS = new Set([
  'ltd',
  'limited',
  'plc',
  'inc',
  'incorporated',
  'llc',
  'nigeria',
  'nig',
  'company',
  'co',
]);

@Injectable()
export class QoreIdService {
  private readonly logger = new Logger(QoreIdService.name);
  private readonly nodeEnv: string;
  private readonly baseUrl: string;
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly webhookSecret: string;
  private readonly defaultTier: QoreIdVerificationTier;
  private readonly requestTimeoutMs: number;

  private tokenCache: { accessToken: string; expiresAt: number } | null = null;
  private recordsByReference: Map<string, QoreIdCacVerificationRecord> =
    new Map();
  private recordsByPscId: Map<string, QoreIdCacVerificationRecord> = new Map();

  constructor(private readonly configService: ConfigService) {
    this.nodeEnv = (
      this.configService.get<string>('NODE_ENV') ||
      process.env.NODE_ENV ||
      'development'
    ).toLowerCase();

    this.baseUrl = (
      this.configService.get<string>('QOREID_BASE_URL') ||
      'https://api.qoreid.com'
    ).replace(/\/+$/, '');

    const configuredClientId = this.configService
      .get<string>('QOREID_CLIENT_ID')
      ?.trim();
    const configuredClientSecret = this.configService
      .get<string>('QOREID_CLIENT_SECRET')
      ?.trim();
    const configuredWebhookSecret = this.configService
      .get<string>('QOREID_WEBHOOK_SECRET')
      ?.trim();

    if (this.nodeEnv === 'production') {
      if (
        !configuredClientId ||
        !configuredClientSecret ||
        configuredClientId.startsWith('qoreid_test_mock') ||
        configuredClientSecret.startsWith('qoreid_test_mock')
      ) {
        throw new Error(
          'QOREID_CLIENT_ID and QOREID_CLIENT_SECRET must be configured with non-mock credentials in production.',
        );
      }

      if (configuredWebhookSecret?.startsWith('qoreid_test_mock')) {
        throw new Error(
          'QOREID_WEBHOOK_SECRET must not be a mock secret in production.',
        );
      }
    }

    this.clientId = configuredClientId || 'qoreid_test_mock_client_id';
    this.clientSecret =
      configuredClientSecret || 'qoreid_test_mock_client_secret';
    this.webhookSecret = configuredWebhookSecret || this.clientSecret;
    const configuredTier = this.configService.get<string>(
      'QOREID_CAC_TIER',
      'basic',
    );
    this.defaultTier = configuredTier === 'premium' ? 'premium' : 'basic';
    this.requestTimeoutMs = Number(
      this.configService.get<number>('QOREID_REQUEST_TIMEOUT_MS', 15000),
    );
  }

  get isMockMode(): boolean {
    if (this.nodeEnv === 'production') {
      return false;
    }

    return (
      !this.clientId ||
      !this.clientSecret ||
      this.clientId.startsWith('qoreid_test_mock') ||
      this.clientSecret.startsWith('qoreid_test_mock') ||
      this.nodeEnv === 'test'
    );
  }

  /**
   * Normalizes a CAC registration number (e.g. "RC-1234567" -> "RC1234567")
   * and extracts the numeric/core RC identifier for QoreID API lookup.
   */
  normalizeRegNumber(regNumber: string): {
    formatted: string;
    lookupValue: string;
  } {
    const cleaned = (regNumber || '').trim().toUpperCase();
    const compact = cleaned.replace(/[\s-]+/g, '');
    const numericPart = compact.replace(/^(RC|BN|IT|LP|LLP)/i, '');
    return {
      formatted: compact || cleaned,
      lookupValue: numericPart || compact,
    };
  }

  /**
   * Compares the PSC's submitted legal company name against the official CAC company name
   * returned by QoreID, ignoring case, punctuation, and standard corporate suffixes.
   */
  isCompanyNameMatch(requestedName: string, officialCacName: string): boolean {
    const tokenize = (name: string): string[] =>
      (name || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((token) => token.length > 0 && !CORPORATE_SUFFIX_TOKENS.has(token));

    const reqTokens = tokenize(requestedName);
    const cacTokens = tokenize(officialCacName);

    if (reqTokens.length === 0 || cacTokens.length === 0) {
      return false;
    }

    const reqJoined = reqTokens.join(' ');
    const cacJoined = cacTokens.join(' ');
    if (reqJoined === cacJoined) {
      return true;
    }

    if (reqJoined.includes(cacJoined) || cacJoined.includes(reqJoined)) {
      return true;
    }

    const cacSet = new Set(cacTokens);
    const matchingTokens = reqTokens.filter((t) => cacSet.has(t));
    return (
      matchingTokens.length / Math.max(reqTokens.length, cacTokens.length) >=
      0.6
    );
  }

  /**
   * Initiates a QoreID CAC verification record during PSC registration.
   * Assigns a unique QoreID reference (`QORE-CAC-...`) and stores the pending record.
   */
  initiateCacVerification(
    params: QoreIdCacVerificationParams,
  ): QoreIdCacVerificationRecord {
    const reference =
      params.existingReference ||
      `QORE-CAC-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const { formatted } = this.normalizeRegNumber(params.regNumber);
    const tier = params.tier || this.defaultTier;

    const record: QoreIdCacVerificationRecord = {
      id: `qore-${crypto.randomUUID()}`,
      provider: 'QoreId',
      reference,
      pscId: params.pscId,
      regNumber: params.regNumber,
      normalizedRegNumber: formatted,
      requestedCompanyName: params.legalCompanyName,
      tier,
      status: 'PENDING',
      cacCheck: 'pending',
      nameMatch: false,
      companyStatusActive: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.recordsByReference.set(reference, record);
    this.recordsByPscId.set(params.pscId, record);

    this.logger.log(
      `[QoreID] Initiated CAC verification ${reference} for PSC ${params.pscId} (${params.regNumber})`,
    );

    return record;
  }

  /**
   * Executes CAC verification against QoreID API (`/v1/ng/identities/cac-basic` or `/v2/ng/identities/cac-premium`).
   */
  async verifyCac(
    params: QoreIdCacVerificationParams,
  ): Promise<QoreIdCacVerificationRecord> {
    if (!params.regNumber || !params.regNumber.trim()) {
      throw new BadRequestException(
        'CAC company registration number (regNumber) is required for QoreID verification',
      );
    }

    const existing =
      (params.existingReference &&
        this.recordsByReference.get(params.existingReference)) ||
      this.recordsByPscId.get(params.pscId);

    const reference =
      existing?.reference ||
      params.existingReference ||
      `QORE-CAC-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const { formatted, lookupValue } = this.normalizeRegNumber(
      params.regNumber,
    );
    const tier = params.tier || existing?.tier || this.defaultTier;

    if (this.isMockMode) {
      return this.verifyCacInMockMode(
        params,
        reference,
        formatted,
        lookupValue,
        tier,
        existing,
      );
    }

    try {
      const accessToken = await this.getAccessToken();
      const endpoint =
        tier === 'premium'
          ? '/v2/ng/identities/cac-premium'
          : '/v1/ng/identities/cac-basic';

      const response = await fetch(`${this.baseUrl}${endpoint}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          regNumber: lookupValue,
        }),
        signal: AbortSignal.timeout(this.requestTimeoutMs),
      });

      const json = (await response.json().catch(() => ({}))) as Record<
        string,
        any
      >;

      if (!response.ok) {
        const errorMessage =
          json.message ||
          json.error ||
          `QoreID CAC lookup failed with HTTP ${response.status}`;

        if (response.status === 404 || response.status === 400) {
          const rejectedRecord: QoreIdCacVerificationRecord = {
            id: existing?.id || `qore-${crypto.randomUUID()}`,
            provider: 'QoreId',
            reference,
            pscId: params.pscId,
            regNumber: params.regNumber,
            normalizedRegNumber: formatted,
            requestedCompanyName: params.legalCompanyName,
            tier,
            status: 'REJECTED',
            cacCheck: 'unverified',
            nameMatch: false,
            companyStatusActive: false,
            rejectionReason: errorMessage,
            createdAt: existing?.createdAt || new Date(),
            updatedAt: new Date(),
          };
          this.saveRecord(rejectedRecord);
          return rejectedRecord;
        }

        throw new BadGatewayException(errorMessage);
      }

      const providerId = json.id ? `QORE-CAC-${json.id}` : reference;
      const cacPayload = (json.cac || {}) as Record<string, any>;
      const cacCheckRaw =
        json.summary?.cac_check || json.status?.status || 'unverified';
      const isCacVerified =
        String(cacCheckRaw).toLowerCase() === 'verified' &&
        Boolean(cacPayload.companyName || cacPayload.rcNumber);

      const officialCompanyName = String(
        cacPayload.companyName || params.legalCompanyName,
      );
      const companyStatus = String(cacPayload.status || 'ACTIVE').toUpperCase();
      const companyStatusActive = companyStatus === 'ACTIVE';
      const nameMatch = this.isCompanyNameMatch(
        params.legalCompanyName,
        officialCompanyName,
      );

      const cacDetails: QoreIdCacCompanyDetails = {
        rcNumber: String(cacPayload.rcNumber || lookupValue),
        companyName: officialCompanyName,
        companyType: cacPayload.companyType,
        registrationDate: cacPayload.registrationDate,
        status: companyStatus,
        headOfficeAddress: cacPayload.headOfficeAddress,
        branchAddress: cacPayload.branchAddress,
        companyEmail: cacPayload.companyEmail,
        city: cacPayload.city,
        lga: cacPayload.lga,
        state: cacPayload.state,
        classification: cacPayload.classification,
        shareCapital: cacPayload.shareCapital,
        affiliates: Array.isArray(cacPayload.affiliates)
          ? cacPayload.affiliates
          : undefined,
      };

      const passedAllChecks =
        isCacVerified && companyStatusActive && nameMatch;
      let rejectionReason: string | undefined;
      if (!isCacVerified) {
        rejectionReason = 'CAC registration number could not be verified on QoreID';
      } else if (!companyStatusActive) {
        rejectionReason = `CAC company status is ${companyStatus} (must be ACTIVE)`;
      } else if (!nameMatch) {
        rejectionReason = `Registered CAC company name "${officialCompanyName}" does not match submitted legal name "${params.legalCompanyName}"`;
      }

      const record: QoreIdCacVerificationRecord = {
        id: existing?.id || `qore-${crypto.randomUUID()}`,
        provider: 'QoreId',
        reference: providerId,
        pscId: params.pscId,
        regNumber: params.regNumber,
        normalizedRegNumber: formatted,
        requestedCompanyName: params.legalCompanyName,
        tier,
        status: passedAllChecks ? 'VERIFIED' : 'REJECTED',
        cacCheck: isCacVerified ? 'verified' : 'unverified',
        nameMatch,
        companyStatusActive,
        cacDetails,
        rejectionReason,
        verifiedAt: passedAllChecks ? new Date() : undefined,
        createdAt: existing?.createdAt || new Date(),
        updatedAt: new Date(),
      };

      this.saveRecord(record);
      return record;
    } catch (err: unknown) {
      if (
        err instanceof BadRequestException ||
        err instanceof BadGatewayException
      ) {
        throw err;
      }
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`QoreID CAC verification error: ${message}`);
      throw new BadGatewayException(
        `QoreID CAC verification service error: ${message}`,
      );
    }
  }

  /**
   * Authenticates with QoreID (`POST /token`) using clientId and clientSecret
   * and caches the Bearer token until expiry.
   */
  async getAccessToken(): Promise<string> {
    const now = Date.now();
    if (this.tokenCache && this.tokenCache.expiresAt > now + 30_000) {
      return this.tokenCache.accessToken;
    }

    if (this.isMockMode) {
      return 'mock_qoreid_access_token';
    }

    const response = await fetch(`${this.baseUrl}/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        clientId: this.clientId,
        secret: this.clientSecret,
      }),
      signal: AbortSignal.timeout(this.requestTimeoutMs),
    });

    if (!response.ok) {
      throw new BadGatewayException(
        `Failed to obtain QoreID access token (HTTP ${response.status})`,
      );
    }

    const data = (await response.json()) as {
      accessToken?: string;
      access_token?: string;
      expiresIn?: number;
      expires_in?: number;
    };

    const token = data.accessToken || data.access_token;
    if (!token) {
      throw new BadGatewayException(
        'QoreID authentication response did not include an accessToken',
      );
    }

    const ttlSeconds = Number(data.expiresIn || data.expires_in || 3600);
    this.tokenCache = {
      accessToken: token,
      expiresAt: now + ttlSeconds * 1000,
    };

    return token;
  }

  /**
   * Validates QoreID webhook HMAC-SHA512 signature (`x-qoreid-signature` or `x-verifyme-signature`).
   */
  verifyWebhookSignature(
    signature: string,
    payload: string | Buffer | object,
  ): boolean {
    if (!signature) {
      return false;
    }

    if (
      this.isMockMode &&
      this.nodeEnv === 'test' &&
      signature === 'test-qoreid-signature'
    ) {
      return true;
    }

    try {
      const payloadString =
        typeof payload === 'string'
          ? payload
          : Buffer.isBuffer(payload)
            ? payload.toString('utf8')
            : JSON.stringify(payload);

      const hash = crypto
        .createHmac('sha512', this.webhookSecret)
        .update(payloadString)
        .digest('hex')
        .toLowerCase();

      const normalizedSignature = signature.trim().toLowerCase();
      if (!/^[0-9a-f]+$/.test(normalizedSignature)) {
        return false;
      }

      const expectedBuf = Buffer.from(hash, 'hex');
      const receivedBuf = Buffer.from(normalizedSignature, 'hex');

      if (
        normalizedSignature.length !== hash.length ||
        expectedBuf.length !== receivedBuf.length
      ) {
        return false;
      }

      return crypto.timingSafeEqual(expectedBuf, receivedBuf);
    } catch (error) {
      this.logger.warn(`QoreID webhook signature check failed: ${error}`);
      return false;
    }
  }

  /**
   * Reconciles an incoming QoreID webhook event against stored verification records.
   */
  processWebhookEvent(
    event: QoreIdWebhookEvent,
  ): QoreIdCacVerificationRecord | null {
    const reference =
      event.reference ||
      event.metadata?.reference ||
      (event.id ? `QORE-CAC-${event.id}` : undefined);
    const pscId = event.metadata?.pscId;

    const existing =
      (reference ? this.recordsByReference.get(reference) : undefined) ||
      (pscId ? this.recordsByPscId.get(pscId) : undefined);

    const targetPscId = pscId || existing?.pscId;
    if (!targetPscId) {
      return null;
    }

    const cacPayload = event.cac || {};
    const cacCheckRaw =
      event.summary?.cac_check || event.status?.status || 'unverified';
    const isCacVerified = String(cacCheckRaw).toLowerCase() === 'verified';
    const companyStatus = String(cacPayload.status || 'ACTIVE').toUpperCase();
    const companyStatusActive = companyStatus === 'ACTIVE';

    const requestedCompanyName =
      existing?.requestedCompanyName ||
      cacPayload.companyName ||
      'Verified PSC Company';
    const officialCompanyName =
      cacPayload.companyName || requestedCompanyName;
    const nameMatch = this.isCompanyNameMatch(
      requestedCompanyName,
      officialCompanyName,
    );

    const passedAllChecks = isCacVerified && companyStatusActive && nameMatch;
    const resolvedRef =
      reference ||
      existing?.reference ||
      `QORE-CAC-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const regNumber =
      cacPayload.rcNumber || existing?.regNumber || 'RC-UNKNOWN';
    const { formatted } = this.normalizeRegNumber(regNumber);

    const updated: QoreIdCacVerificationRecord = {
      id: existing?.id || `qore-${crypto.randomUUID()}`,
      provider: 'QoreId',
      reference: resolvedRef,
      pscId: targetPscId,
      regNumber,
      normalizedRegNumber: formatted,
      requestedCompanyName,
      tier: existing?.tier || this.defaultTier,
      status: passedAllChecks ? 'VERIFIED' : 'REJECTED',
      cacCheck: isCacVerified ? 'verified' : 'unverified',
      nameMatch,
      companyStatusActive,
      cacDetails: {
        rcNumber: String(cacPayload.rcNumber || formatted),
        companyName: officialCompanyName,
        companyType: cacPayload.companyType,
        registrationDate: cacPayload.registrationDate,
        status: companyStatus,
        headOfficeAddress: cacPayload.headOfficeAddress,
        branchAddress: cacPayload.branchAddress,
        companyEmail: cacPayload.companyEmail,
        city: cacPayload.city,
        lga: cacPayload.lga,
        state: cacPayload.state,
        classification: cacPayload.classification,
        shareCapital: cacPayload.shareCapital,
        affiliates: cacPayload.affiliates,
      },
      rejectionReason: passedAllChecks
        ? undefined
        : !isCacVerified
          ? 'CAC check failed in QoreID webhook'
          : !companyStatusActive
            ? `CAC company status is ${companyStatus}`
            : `Company name mismatch ("${officialCompanyName}" vs "${requestedCompanyName}")`,
      verifiedAt: passedAllChecks ? new Date() : undefined,
      createdAt: existing?.createdAt || new Date(),
      updatedAt: new Date(),
    };

    this.saveRecord(updated);
    return updated;
  }

  getVerificationByPscId(
    pscId: string,
  ): QoreIdCacVerificationRecord | undefined {
    return this.recordsByPscId.get(pscId);
  }

  getVerificationByReference(
    reference: string,
  ): QoreIdCacVerificationRecord | undefined {
    return this.recordsByReference.get(reference);
  }

  private verifyCacInMockMode(
    params: QoreIdCacVerificationParams,
    reference: string,
    formatted: string,
    lookupValue: string,
    tier: QoreIdVerificationTier,
    existing?: QoreIdCacVerificationRecord,
  ): QoreIdCacVerificationRecord {
    const upperReg = formatted.toUpperCase();
    const isSimulatedInvalid =
      upperReg.includes('INVALID') ||
      upperReg.includes('REJECT') ||
      upperReg.includes('FAIL') ||
      lookupValue === '000000';
    const isSimulatedInactive = upperReg.includes('INACTIVE');
    const isSimulatedMismatch = params.legalCompanyName
      .toUpperCase()
      .includes('MISMATCH');

    if (isSimulatedInvalid) {
      const rejected: QoreIdCacVerificationRecord = {
        id: existing?.id || `qore-${crypto.randomUUID()}`,
        provider: 'QoreId',
        reference,
        pscId: params.pscId,
        regNumber: params.regNumber,
        normalizedRegNumber: formatted,
        requestedCompanyName: params.legalCompanyName,
        tier,
        status: 'REJECTED',
        cacCheck: 'unverified',
        nameMatch: false,
        companyStatusActive: false,
        rejectionReason:
          'CAC registration number was not found in the Corporate Affairs Commission registry via QoreID',
        createdAt: existing?.createdAt || new Date(),
        updatedAt: new Date(),
      };
      this.saveRecord(rejected);
      return rejected;
    }

    const officialCompanyName = isSimulatedMismatch
      ? 'Unrelated Enterprise Holdings Limited'
      : params.legalCompanyName;
    const companyStatus = isSimulatedInactive ? 'INACTIVE' : 'ACTIVE';
    const companyStatusActive = companyStatus === 'ACTIVE';
    const nameMatch = this.isCompanyNameMatch(
      params.legalCompanyName,
      officialCompanyName,
    );
    const passedAllChecks = companyStatusActive && nameMatch;

    const cacDetails: QoreIdCacCompanyDetails = {
      rcNumber: lookupValue,
      companyName: officialCompanyName,
      companyType: 'PRIVATE_COMPANY_LIMITED_BY_SHARES',
      registrationDate: '2019-06-15T00:00:00.000+00:00',
      status: companyStatus,
      headOfficeAddress: 'Lagos, Nigeria',
      classification: 'Company',
      ...(tier === 'premium'
        ? {
            shareCapital: '10000000',
            affiliates: [
              {
                name: 'Authorized Company Director',
                type: 'DIRECTOR',
              },
            ],
          }
        : {}),
    };

    const record: QoreIdCacVerificationRecord = {
      id: existing?.id || `qore-${crypto.randomUUID()}`,
      provider: 'QoreId',
      reference,
      pscId: params.pscId,
      regNumber: params.regNumber,
      normalizedRegNumber: formatted,
      requestedCompanyName: params.legalCompanyName,
      tier,
      status: passedAllChecks ? 'VERIFIED' : 'REJECTED',
      cacCheck: 'verified',
      nameMatch,
      companyStatusActive,
      cacDetails,
      rejectionReason: passedAllChecks
        ? undefined
        : !companyStatusActive
          ? `CAC company status is ${companyStatus} (must be ACTIVE)`
          : `Registered CAC company name "${officialCompanyName}" does not match submitted legal name "${params.legalCompanyName}"`,
      verifiedAt: passedAllChecks ? new Date() : undefined,
      createdAt: existing?.createdAt || new Date(),
      updatedAt: new Date(),
    };

    this.saveRecord(record);
    this.logger.log(
      `[QoreID Mock] Completed CAC verification ${reference} for PSC ${params.pscId}: ${record.status}`,
    );

    return record;
  }

  private saveRecord(record: QoreIdCacVerificationRecord): void {
    this.recordsByReference.set(record.reference, record);
    this.recordsByPscId.set(record.pscId, record);
  }
}

