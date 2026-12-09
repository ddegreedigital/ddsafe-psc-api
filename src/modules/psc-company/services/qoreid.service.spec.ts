import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { QoreIdService } from './qoreid.service';

describe('QoreIdService - CAC Verification Integration', () => {
  let qoreIdService: QoreIdService;
  let configService: ConfigService;
  const mockWebhookSecret = 'qoreid_test_mock_webhook_secret_unit';

  beforeEach(() => {
    configService = {
      get: jest.fn((key: string, defaultValue?: unknown) => {
        if (key === 'QOREID_BASE_URL') return 'https://api.qoreid.com';
        if (key === 'QOREID_CLIENT_ID') return 'qoreid_test_mock_client_id';
        if (key === 'QOREID_CLIENT_SECRET')
          return 'qoreid_test_mock_client_secret';
        if (key === 'QOREID_WEBHOOK_SECRET') return mockWebhookSecret;
        if (key === 'QOREID_CAC_TIER') return 'basic';
        return defaultValue;
      }),
    } as unknown as ConfigService;

    qoreIdService = new QoreIdService(configService);
  });

  it('should initiate CAC verification and generate a QoreID provider reference', () => {
    const record = qoreIdService.initiateCacVerification({
      pscId: 'psc-test-001',
      regNumber: 'RC-1234567',
      legalCompanyName: 'Alpha Shield Security Ltd',
    });

    expect(record.provider).toBe('QoreId');
    expect(record.reference).toMatch(/^QORE-CAC-/);
    expect(record.status).toBe('PENDING');
    expect(record.normalizedRegNumber).toBe('RC1234567');
  });

  it('should verify a valid CAC registration number and match company name', async () => {
    const init = qoreIdService.initiateCacVerification({
      pscId: 'psc-test-002',
      regNumber: 'RC-8899001',
      legalCompanyName: 'Sentinel Guard Services Limited',
    });

    const verified = await qoreIdService.verifyCac({
      pscId: 'psc-test-002',
      regNumber: 'RC-8899001',
      legalCompanyName: 'Sentinel Guard Services Ltd',
      existingReference: init.reference,
      tier: 'premium',
    });

    expect(verified.status).toBe('VERIFIED');
    expect(verified.cacCheck).toBe('verified');
    expect(verified.nameMatch).toBe(true);
    expect(verified.companyStatusActive).toBe(true);
    expect(verified.reference).toBe(init.reference);
    expect(verified.cacDetails?.rcNumber).toBe('8899001');
    expect(verified.cacDetails?.affiliates?.length).toBeGreaterThan(0);
  });

  it('should reject an invalid or unverified CAC registration number', async () => {
    const rejected = await qoreIdService.verifyCac({
      pscId: 'psc-test-003',
      regNumber: 'RC-INVALID-999',
      legalCompanyName: 'Unregistered Security Co',
    });

    expect(rejected.status).toBe('REJECTED');
    expect(rejected.cacCheck).toBe('unverified');
    expect(rejected.rejectionReason).toBeDefined();
  });

  it('should reject when official CAC company name does not match submitted legal name', async () => {
    const mismatch = await qoreIdService.verifyCac({
      pscId: 'psc-test-004',
      regNumber: 'RC-5544332',
      legalCompanyName: 'Mismatch Security Services Ltd',
    });

    expect(mismatch.status).toBe('REJECTED');
    expect(mismatch.nameMatch).toBe(false);
    expect(mismatch.rejectionReason).toContain('does not match');
  });

  it('should accurately verify HMAC SHA-512 webhook signature', () => {
    const payload = JSON.stringify({
      id: 1585,
      summary: { cac_check: 'verified' },
      status: { state: 'complete', status: 'verified' },
      cac: {
        rcNumber: '1234567',
        companyName: 'Alpha Shield Security Ltd',
        status: 'ACTIVE',
      },
      metadata: { pscId: 'psc-test-001' },
    });

    const validSignature = crypto
      .createHmac('sha512', mockWebhookSecret)
      .update(payload)
      .digest('hex');

    expect(
      qoreIdService.verifyWebhookSignature(validSignature, payload),
    ).toBe(true);
    expect(
      qoreIdService.verifyWebhookSignature('invalid-signature', payload),
    ).toBe(false);
    expect(qoreIdService.verifyWebhookSignature('', payload)).toBe(false);
  });

  it('should call live QoreID /token and /v1/ng/identities/cac-basic when not in mock mode', async () => {
    const liveConfig = {
      get: jest.fn((key: string, defaultValue?: unknown) => {
        if (key === 'QOREID_BASE_URL') return 'https://api.qoreid.com';
        if (key === 'QOREID_CLIENT_ID') return 'live_client_id_abc';
        if (key === 'QOREID_CLIENT_SECRET') return 'live_client_secret_xyz';
        if (key === 'QOREID_CAC_TIER') return 'basic';
        return defaultValue;
      }),
    } as unknown as ConfigService;

    const liveService = new QoreIdService(liveConfig);
    jest.spyOn(liveService, 'isMockMode', 'get').mockReturnValue(false);

    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          accessToken: 'live_jwt_token_123',
          expiresIn: 3600,
        }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          id: 98765,
          summary: { cac_check: 'verified' },
          status: { state: 'complete', status: 'verified' },
          cac: {
            rcNumber: '11000011',
            companyName: 'SecureForce Security Services Limited',
            companyType: 'PRIVATE_COMPANY_LIMITED_BY_SHARES',
            status: 'ACTIVE',
            city: 'Ikeja',
          },
        }),
      } as Response);

    const result = await liveService.verifyCac({
      pscId: 'psc-live-001',
      regNumber: 'RC-11000011',
      legalCompanyName: 'SecureForce Security Services Ltd',
    });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(fetchSpy).toHaveBeenNthCalledWith(
      1,
      'https://api.qoreid.com/token',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(fetchSpy).toHaveBeenNthCalledWith(
      2,
      'https://api.qoreid.com/v1/ng/identities/cac-basic',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ regNumber: '11000011' }),
      }),
    );
    expect(result.status).toBe('VERIFIED');
    expect(result.reference).toBe('QORE-CAC-98765');
    expect(result.nameMatch).toBe(true);

    fetchSpy.mockRestore();
  });

  it('should fail fast in non-test environments (production, staging, development) if QOREID_CLIENT_ID or QOREID_CLIENT_SECRET is missing or mock', () => {
    for (const env of ['production', 'staging', 'development']) {
      const missingConfig = new ConfigService({
        NODE_ENV: env,
      });
      expect(() => new QoreIdService(missingConfig)).toThrow(
        /QOREID_CLIENT_ID and QOREID_CLIENT_SECRET must be configured with real \(sandbox or live\) non-mock credentials in non-test environments/,
      );

      const mockConfig = new ConfigService({
        NODE_ENV: env,
        QOREID_CLIENT_ID: 'qoreid_test_mock_client_id',
        QOREID_CLIENT_SECRET: 'qoreid_test_mock_client_secret',
      });
      expect(() => new QoreIdService(mockConfig)).toThrow(
        /QOREID_CLIENT_ID and QOREID_CLIENT_SECRET must be configured with real \(sandbox or live\) non-mock credentials in non-test environments/,
      );
    }
  });

  it('should disable mock mode on staging and production and only accept test-qoreid-signature in test mode', () => {
    const stagingService = new QoreIdService(
      new ConfigService({
        NODE_ENV: 'staging',
        QOREID_CLIENT_ID: 'sandbox_qoreid_client_id',
        QOREID_CLIENT_SECRET: 'sandbox_qoreid_client_secret',
      }),
    );
    expect(stagingService.isMockMode).toBe(false);
    expect(
      stagingService.verifyWebhookSignature('test-qoreid-signature', {
        id: 123,
      }),
    ).toBe(false);

    const prodService = new QoreIdService(
      new ConfigService({
        NODE_ENV: 'production',
        QOREID_CLIENT_ID: 'live_qoreid_client_id',
        QOREID_CLIENT_SECRET: 'live_qoreid_client_secret',
      }),
    );
    expect(prodService.isMockMode).toBe(false);
    expect(
      prodService.verifyWebhookSignature('test-qoreid-signature', { id: 123 }),
    ).toBe(false);

    expect(
      qoreIdService.verifyWebhookSignature('test-qoreid-signature', { id: 123 }),
    ).toBe(true);
  });
});

