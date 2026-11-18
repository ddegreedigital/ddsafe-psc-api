import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import {
  PaystackInitializeData,
  PaystackInitializeParams,
  PaystackTransactionRecord,
  PaystackVerifyData,
  PaystackWebhookEvent,
} from '../interfaces/paystack.interface';

@Injectable()
export class PaystackService {
  private readonly logger = new Logger(PaystackService.name);
  private readonly nodeEnv: string;
  private readonly secretKey: string;
  private readonly publicKey: string;
  private readonly baseUrl: string;
  private readonly defaultCallbackUrl: string;
  private readonly monthlySubscriptionFee: number;
  private readonly annualSubscriptionFee: number;

  // Transaction audit store (in-memory + database sync)
  private transactions: Map<string, PaystackTransactionRecord> = new Map();

  constructor(private readonly configService: ConfigService) {
    this.nodeEnv = (
      this.configService.get<string>('NODE_ENV') ||
      process.env.NODE_ENV ||
      'development'
    ).toLowerCase();

    const configuredSecretKey = this.configService
      .get<string>('PAYSTACK_SECRET_KEY')
      ?.trim();
    const configuredPublicKey = this.configService
      .get<string>('PAYSTACK_PUBLIC_KEY')
      ?.trim();

    if (
      this.nodeEnv === 'production' &&
      (!configuredSecretKey || configuredSecretKey.startsWith('sk_test_mock'))
    ) {
      throw new Error(
        'PAYSTACK_SECRET_KEY must be configured with a non-mock key in production.',
      );
    }

    if (
      this.nodeEnv === 'production' &&
      configuredPublicKey?.startsWith('pk_test_mock')
    ) {
      throw new Error(
        'PAYSTACK_PUBLIC_KEY must not be a mock key in production.',
      );
    }

    this.secretKey = configuredSecretKey || 'sk_test_mock_paystack_secret_key';
    this.publicKey =
      configuredPublicKey ||
      (this.nodeEnv === 'production' ? '' : 'pk_test_mock_paystack_public_key');
    this.baseUrl =
      this.configService.get<string>('PAYSTACK_BASE_URL') ||
      'https://api.paystack.co';
    this.defaultCallbackUrl =
      this.configService.get<string>('PAYSTACK_CALLBACK_URL') ||
      'https://psc.ddsafe.ng/billing/callback';
    this.monthlySubscriptionFee = Number(
      this.configService.get<number>('PAYSTACK_SUBSCRIPTION_MONTHLY_FEE', 150000),
    );
    this.annualSubscriptionFee = Number(
      this.configService.get<number>('PAYSTACK_SUBSCRIPTION_ANNUAL_FEE', 1500000),
    );
  }

  get isMockMode(): boolean {
    if (this.nodeEnv === 'production') {
      return false;
    }

    return (
      this.secretKey.startsWith('sk_test_mock') ||
      this.nodeEnv === 'test'
    );
  }

  getSubscriptionFee(billingFrequency: 'MONTHLY' | 'ANNUAL'): number {
    return billingFrequency === 'ANNUAL'
      ? this.annualSubscriptionFee
      : this.monthlySubscriptionFee;
  }

  /**
   * Initializes a payment session on Paystack.
   * Converts amount in NGN to kobo (amount * 100).
   */
  async initializePayment(
    params: PaystackInitializeParams,
  ): Promise<PaystackInitializeData> {
    const reference =
      params.reference ||
      `PSTK-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const amountInKobo = Math.round(params.amount * 100);
    const currency = params.currency || 'NGN';

    const pscId = params.metadata?.pscId || 'default-psc';
    const type = params.metadata?.type || 'INVOICE_PAYMENT';
    const invoiceId = params.metadata?.invoiceId;

    // In mock or offline/test environment, avoid calling external network
    if (this.isMockMode) {
      const authorizationUrl = `https://checkout.paystack.com/${reference}`;
      const accessCode = `acc_${reference}`;

      const record: PaystackTransactionRecord = {
        id: `tx-${Date.now()}`,
        reference,
        amount: params.amount,
        currency,
        status: 'PENDING',
        type,
        pscId,
        invoiceId,
        customerEmail: params.email,
        authorizationUrl,
        accessCode,
        metadata: params.metadata,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      this.transactions.set(reference, record);

      this.logger.log(
        `[Paystack Mock] Initialized transaction ${reference} for ${params.email} (NGN ${params.amount})`,
      );

      return {
        authorizationUrl,
        accessCode,
        reference,
        amount: params.amount,
        currency,
      };
    }

    try {
      const payload: Record<string, any> = {
        email: params.email,
        amount: amountInKobo,
        reference,
        callback_url: params.callbackUrl || this.defaultCallbackUrl,
        metadata: params.metadata,
        currency,
      };
      if (params.channels && params.channels.length > 0) {
        payload.channels = params.channels;
      }

      const res = await fetch(`${this.baseUrl}/transaction/initialize`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const json = await res.json();

      if (!res.ok || !json.status) {
        throw new BadRequestException(
          json.message || 'Failed to initialize Paystack payment',
        );
      }

      const authorizationUrl = json.data.authorization_url;
      const accessCode = json.data.access_code;

      const record: PaystackTransactionRecord = {
        id: `tx-${Date.now()}`,
        reference,
        amount: params.amount,
        currency,
        status: 'PENDING',
        type,
        pscId,
        invoiceId,
        customerEmail: params.email,
        authorizationUrl,
        accessCode,
        metadata: params.metadata,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      this.transactions.set(reference, record);

      return {
        authorizationUrl,
        accessCode,
        reference,
        amount: params.amount,
        currency,
      };
    } catch (err: any) {
      this.logger.error(
        `Failed to initialize Paystack payment: ${err.message}`,
        err.stack,
      );
      if (err instanceof BadRequestException) throw err;
      throw new BadRequestException(
        `Payment gateway initialization error: ${err.message}`,
      );
    }
  }

  /**
   * Verifies a transaction on Paystack by its unique reference.
   */
  async verifyPayment(reference: string): Promise<PaystackVerifyData> {
    const existing = this.transactions.get(reference);

    if (this.isMockMode) {
      const amount = existing?.amount || 2633750;
      const customerEmail = existing?.customerEmail || 'billing@oderasafe.ng';
      const paidAt = new Date();

      if (existing) {
        existing.status = 'SUCCESS';
        existing.paidAt = paidAt;
        existing.updatedAt = new Date();
        this.transactions.set(reference, existing);
      }

      return {
        reference,
        status: 'success',
        amount,
        currency: existing?.currency || 'NGN',
        paidAt,
        channel: 'card',
        customerEmail,
        gatewayResponse: 'Successful (Mock)',
        metadata: existing?.metadata,
      };
    }

    try {
      const res = await fetch(
        `${this.baseUrl}/transaction/verify/${encodeURIComponent(reference)}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${this.secretKey}`,
            'Content-Type': 'application/json',
          },
        },
      );

      const json = await res.json();

      if (!res.ok || !json.status) {
        throw new BadRequestException(
          json.message || 'Payment verification failed on Paystack',
        );
      }

      const data = json.data;
      const amountInNgn = data.amount / 100;
      const status: 'success' | 'failed' | 'abandoned' =
        data.status === 'success'
          ? 'success'
          : data.status === 'failed'
            ? 'failed'
            : 'abandoned';

      if (existing) {
        existing.status = status === 'success' ? 'SUCCESS' : 'FAILED';
        existing.amount = amountInNgn;
        if (data.paid_at) {
          existing.paidAt = new Date(data.paid_at);
        }
        existing.updatedAt = new Date();
        this.transactions.set(reference, existing);
      }

      return {
        reference,
        status,
        amount: amountInNgn,
        currency: data.currency || 'NGN',
        paidAt: data.paid_at ? new Date(data.paid_at) : new Date(),
        channel: data.channel,
        customerEmail: data.customer?.email || existing?.customerEmail || '',
        gatewayResponse: data.gateway_response,
        metadata: data.metadata || existing?.metadata,
      };
    } catch (err: any) {
      this.logger.error(
        `Failed to verify Paystack payment: ${err.message}`,
        err.stack,
      );
      if (err instanceof BadRequestException) throw err;
      throw new BadRequestException(
        `Payment gateway verification error: ${err.message}`,
      );
    }
  }

  /**
   * Validates Paystack webhook HMAC SHA-512 signature.
   */
  verifyWebhookSignature(
    signature: string,
    payload: string | Buffer | object,
  ): boolean {
    if (!signature) {
      return false;
    }

    // Accept special test-signature only in test + mock mode
    if (
      this.isMockMode &&
      this.nodeEnv === 'test' &&
      signature === 'test-signature'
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
        .createHmac('sha512', this.secretKey)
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
      this.logger.warn(`Webhook signature check failed: ${error}`);
      return false;
    }
  }

  /**
   * Retrieves an existing transaction record by reference.
   */
  getTransaction(reference: string): PaystackTransactionRecord | undefined {
    return this.transactions.get(reference);
  }

  /**
   * Lists transactions for a PSC or across the platform.
   */
  listTransactions(pscId?: string): PaystackTransactionRecord[] {
    const list = Array.from(this.transactions.values());
    if (pscId) {
      return list.filter((t) => t.pscId === pscId);
    }
    return list.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  /**
   * Internal helper to record an external/webhook-received transaction.
   */
  upsertTransaction(
    reference: string,
    record: Partial<PaystackTransactionRecord>,
  ): PaystackTransactionRecord {
    const existing = this.transactions.get(reference);
    const updated: PaystackTransactionRecord = {
      id: existing?.id || `tx-${Date.now()}`,
      reference,
      amount: record.amount ?? existing?.amount ?? 0,
      currency: record.currency || existing?.currency || 'NGN',
      status: record.status || existing?.status || 'SUCCESS',
      type: record.type || existing?.type || 'INVOICE_PAYMENT',
      pscId: record.pscId || existing?.pscId || 'default-psc',
      invoiceId: record.invoiceId || existing?.invoiceId,
      customerEmail: record.customerEmail || existing?.customerEmail || '',
      paidAt: record.paidAt || existing?.paidAt || new Date(),
      metadata: { ...existing?.metadata, ...record.metadata },
      createdAt: existing?.createdAt || new Date(),
      updatedAt: new Date(),
    };
    this.transactions.set(reference, updated);
    return updated;
  }
}

