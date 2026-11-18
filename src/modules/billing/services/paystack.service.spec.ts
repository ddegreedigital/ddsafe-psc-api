import { ConfigService } from '@nestjs/config';
import { PaystackService } from './paystack.service';
import * as crypto from 'crypto';

describe('PaystackService - Payment Gateway Integration', () => {
  let paystackService: PaystackService;
  let configService: ConfigService;
  const mockSecretKey = 'sk_test_mock_paystack_secret_key_unit';

  beforeEach(() => {
    configService = {
      get: jest.fn((key: string, defaultValue?: any) => {
        if (key === 'PAYSTACK_SECRET_KEY') return mockSecretKey;
        if (key === 'PAYSTACK_PUBLIC_KEY') return 'pk_test_mock_pub';
        if (key === 'PAYSTACK_BASE_URL') return 'https://api.paystack.co';
        if (key === 'PAYSTACK_CALLBACK_URL') return 'https://psc.ddsafe.ng/callback';
        if (key === 'PAYSTACK_SUBSCRIPTION_MONTHLY_FEE') return 150000;
        if (key === 'PAYSTACK_SUBSCRIPTION_ANNUAL_FEE') return 1500000;
        return defaultValue;
      }),
    } as any;

    paystackService = new PaystackService(configService);
  });

  it('should initialize payment and return authorization URL with reference', async () => {
    const result = await paystackService.initializePayment({
      email: 'finance@oderasafe.ng',
      amount: 2633750,
      metadata: { invoiceId: 'inv-001', pscId: 'psc-secureforce-001' },
    });

    expect(result.authorizationUrl).toContain('https://checkout.paystack.com/');
    expect(result.accessCode).toBeDefined();
    expect(result.reference).toBeDefined();
    expect(result.amount).toBe(2633750);
    expect(result.currency).toBe('NGN');

    const tx = paystackService.getTransaction(result.reference);
    expect(tx).toBeDefined();
    expect(tx?.status).toBe('PENDING');
  });

  it('should verify payment successfully and transition status to SUCCESS', async () => {
    const init = await paystackService.initializePayment({
      email: 'client@estate.ng',
      amount: 500000,
    });

    const verify = await paystackService.verifyPayment(init.reference);
    expect(verify.status).toBe('success');
    expect(verify.amount).toBe(500000);
    expect(verify.channel).toBe('card');

    const tx = paystackService.getTransaction(init.reference);
    expect(tx?.status).toBe('SUCCESS');
    expect(tx?.paidAt).toBeDefined();
  });

  it('should accurately verify HMAC SHA-512 webhook signature', () => {
    const payload = JSON.stringify({
      event: 'charge.success',
      data: { reference: 'REF-123', amount: 100000 },
    });

    const validSignature = crypto
      .createHmac('sha512', mockSecretKey)
      .update(payload)
      .digest('hex');

    expect(paystackService.verifyWebhookSignature(validSignature, payload)).toBe(true);
    expect(paystackService.verifyWebhookSignature('invalid-sig', payload)).toBe(false);
    expect(paystackService.verifyWebhookSignature('', payload)).toBe(false);
  });

  it('should return correct subscription pricing for Monthly and Annual frequencies', () => {
    expect(paystackService.getSubscriptionFee('MONTHLY')).toBe(150000);
    expect(paystackService.getSubscriptionFee('ANNUAL')).toBe(1500000);
  });

  it('should fail fast in production if PAYSTACK_SECRET_KEY is missing or a mock key', () => {
    const missingProdConfig = new ConfigService({
      NODE_ENV: 'production',
    });
    expect(() => new PaystackService(missingProdConfig)).toThrow(
      /PAYSTACK_SECRET_KEY must be configured with a non-mock key in production/,
    );

    const mockProdConfig = new ConfigService({
      NODE_ENV: 'production',
      PAYSTACK_SECRET_KEY: 'sk_test_mock_paystack_secret_key',
    });
    expect(() => new PaystackService(mockProdConfig)).toThrow(
      /PAYSTACK_SECRET_KEY must be configured with a non-mock key in production/,
    );
  });

  it('should reject test-signature outside NODE_ENV=test and allow it only in test mode', () => {
    const devService = new PaystackService(
      new ConfigService({
        NODE_ENV: 'development',
        PAYSTACK_SECRET_KEY: 'sk_test_mock_paystack_dev',
      }),
    );
    expect(devService.isMockMode).toBe(true);
    expect(
      devService.verifyWebhookSignature('test-signature', { event: 'charge.success' }),
    ).toBe(false);

    const prodService = new PaystackService(
      new ConfigService({
        NODE_ENV: 'production',
        PAYSTACK_SECRET_KEY: 'sk_live_real_secret_key_for_prod',
        PAYSTACK_PUBLIC_KEY: 'pk_live_real_public_key_for_prod',
      }),
    );
    expect(prodService.isMockMode).toBe(false);
    expect(
      prodService.verifyWebhookSignature('test-signature', { event: 'charge.success' }),
    ).toBe(false);

    expect(
      paystackService.verifyWebhookSignature('test-signature', { event: 'charge.success' }),
    ).toBe(true);
  });
});

