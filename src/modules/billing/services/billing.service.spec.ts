import { BillingService } from './billing.service';
import { ContractsService } from '../../contracts/services/contracts.service';
import { PaystackService } from './paystack.service';
import { PscCompanyService } from '../../psc-company/services/psc-company.service';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

describe('BillingService - Invoicing & Paystack Integration', () => {
  let billingService: BillingService;
  let contractsService: ContractsService;
  let paystackService: PaystackService;
  let pscCompanyService: PscCompanyService;
  const pscId = 'psc-secureforce-001';

  beforeEach(() => {
    contractsService = {
      findById: jest.fn().mockResolvedValue({
        id: 'contract-oderasafe-001',
        pscId,
        estateId: 'estate-oderasafe',
        contractReference: 'CNT-ODERA-2026-001',
        requiredGuardHeadcount: 20,
        agreedFee: 2000000,
        currency: 'NGN',
      }),
    } as any;

    const configService = {
      get: jest.fn((key: string, def?: any) => {
        if (key === 'PAYSTACK_SECRET_KEY') return 'sk_test_mock_paystack';
        if (key === 'PAYSTACK_SUBSCRIPTION_MONTHLY_FEE') return 150000;
        if (key === 'PAYSTACK_SUBSCRIPTION_ANNUAL_FEE') return 1500000;
        return def;
      }),
    } as any;

    paystackService = new PaystackService(configService);

    pscCompanyService = {
      findById: jest.fn().mockResolvedValue({
        id: pscId,
        legalCompanyName: 'SecureForce Ltd',
        eligibleForMultiSite: true,
        isActivated: false,
      }),
      activateProduct: jest.fn().mockResolvedValue({
        id: pscId,
        isActivated: true,
        subscriptionBillingFrequency: 'ANNUAL',
      }),
    } as any;

    billingService = new BillingService(
      contractsService,
      paystackService,
      pscCompanyService,
    );
  });

  it('should generate an invoice with 7.5% VAT and calculate total balance', async () => {
    const invoice = await billingService.generateInvoice(pscId, {
      estateId: 'estate-oderasafe',
      contractId: 'contract-oderasafe-001',
      billingPeriod: '2026-11',
      dueDate: '2026-11-25T23:59:59.000Z',
    });

    expect(invoice.subtotal).toBe(2000000);
    expect(invoice.taxAmount).toBe(150000); // 7.5% of 2M
    expect(invoice.totalAmount).toBe(2150000);
    expect(invoice.status).toBe('ISSUED');
    expect(invoice.invoiceNumber).toBe('INV-CNT-ODERA-2026-001-202611');
  });

  it('should throw ConflictException when an invoice for the same cycle already exists', async () => {
    await billingService.generateInvoice(pscId, {
      estateId: 'estate-oderasafe',
      contractId: 'contract-oderasafe-001',
      billingPeriod: '2026-12',
      dueDate: '2026-12-25T23:59:59.000Z',
    });

    await expect(
      billingService.generateInvoice(pscId, {
        estateId: 'estate-oderasafe',
        contractId: 'contract-oderasafe-001',
        billingPeriod: '2026-12',
        dueDate: '2026-12-25T23:59:59.000Z',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('should update paid amount and transition status to PAID when balance is cleared', async () => {
    const invoice = await billingService.generateInvoice(pscId, {
      estateId: 'estate-oderasafe',
      contractId: 'contract-oderasafe-001',
      billingPeriod: '2027-01',
      dueDate: '2027-01-25T23:59:59.000Z',
    });

    const updated = await billingService.recordPayment(pscId, invoice.id, {
      amount: 2150000,
      paymentMethod: 'BANK_TRANSFER',
      paymentReference: 'TRX-PAID-FULL-01',
    });

    expect(updated.status).toBe('PAID');
    expect(updated.balanceDue).toBe(0);
    expect(updated.paymentReference).toBe('TRX-PAID-FULL-01');
  });

  // Paystack Invoice Payment Flow
  it('should initialize Paystack payment checkout session for an issued invoice', async () => {
    const invoice = await billingService.generateInvoice(pscId, {
      estateId: 'estate-oderasafe',
      contractId: 'contract-oderasafe-001',
      billingPeriod: '2027-02',
      dueDate: '2027-02-25T23:59:59.000Z',
    });

    const checkout = await billingService.initializeInvoicePayment(pscId, invoice.id, {
      email: 'finance@oderasafe.ng',
    });

    expect(checkout.authorizationUrl).toContain('https://checkout.paystack.com/');
    expect(checkout.reference).toContain('PAY-INV-');
    expect(checkout.amount).toBe(2150000);
  });

  it('should verify Paystack payment and settle the invoice to PAID', async () => {
    const invoice = await billingService.generateInvoice(pscId, {
      estateId: 'estate-oderasafe',
      contractId: 'contract-oderasafe-001',
      billingPeriod: '2027-03',
      dueDate: '2027-03-25T23:59:59.000Z',
    });

    const checkout = await billingService.initializeInvoicePayment(pscId, invoice.id, {
      email: 'finance@oderasafe.ng',
    });

    const result = await billingService.verifyInvoicePayment(
      pscId,
      invoice.id,
      checkout.reference,
    );

    expect(result.invoice.status).toBe('PAID');
    expect(result.invoice.balanceDue).toBe(0);
    expect(result.invoice.paymentMethod).toBe('PAYSTACK');
    expect(result.paymentReceipt.status).toBe('success');
  });

  // Paystack Subscription Flow
  it('should initialize and verify subscription payment for product activation', async () => {
    const initSub = await billingService.initializeSubscriptionPayment({
      pscId,
      billingFrequency: 'ANNUAL',
      email: 'admin@secureforce.ng',
    });

    expect(initSub.authorizationUrl).toBeDefined();
    expect(initSub.amount).toBe(1500000);

    const verifySub = await billingService.verifySubscriptionPayment(
      pscId,
      initSub.reference,
    );
    expect(verifySub.activated).toBe(true);
    expect(pscCompanyService.activateProduct).toHaveBeenCalled();
  });

  // Webhook handling
  it('should process charge.success webhook for invoice reconciliation', async () => {
    const invoice = await billingService.generateInvoice(pscId, {
      estateId: 'estate-oderasafe',
      contractId: 'contract-oderasafe-001',
      billingPeriod: '2027-04',
      dueDate: '2027-04-25T23:59:59.000Z',
    });

    const webhookPayload = {
      event: 'charge.success',
      data: {
        reference: `WEBHOOK-REF-${Date.now()}`,
        amount: 215000000, // in kobo
        currency: 'NGN',
        channel: 'card',
        metadata: {
          type: 'INVOICE_PAYMENT',
          pscId,
          invoiceId: invoice.id,
        },
      },
    };

    const webhookResult = await billingService.handleWebhook(
      'test-signature',
      webhookPayload,
    );

    expect(webhookResult.received).toBe(true);
    expect(webhookResult.processed).toBe(true);

    const updated = await billingService.findById(pscId, invoice.id);
    expect(updated.status).toBe('PAID');
    expect(updated.paymentMethod).toBe('PAYSTACK');
  });

  it('should reject webhook with invalid signature', async () => {
    await expect(
      billingService.handleWebhook('invalid-sig', { event: 'charge.success' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('should prevent double-settlement when the same reference is verified and then re-delivered via webhook', async () => {
    const invoice = await billingService.generateInvoice(pscId, {
      estateId: 'estate-oderasafe',
      contractId: 'contract-oderasafe-001',
      billingPeriod: '2027-05',
      dueDate: '2027-05-25T23:59:59.000Z',
    });

    const checkout = await billingService.initializeInvoicePayment(pscId, invoice.id, {
      email: 'finance@oderasafe.ng',
    });

    await billingService.verifyInvoicePayment(pscId, invoice.id, checkout.reference);

    const webhookResult = await billingService.handleWebhook('test-signature', {
      event: 'charge.success',
      data: {
        reference: checkout.reference,
        amount: 215000000,
        currency: 'NGN',
        metadata: {
          type: 'INVOICE_PAYMENT',
          pscId,
          invoiceId: invoice.id,
        },
      },
    });

    expect(webhookResult.processed).toBe(false);
    const updated = await billingService.findById(pscId, invoice.id);
    expect(updated.paidAmount).toBe(2150000);
  });

  it('should reject cross-invoice reference replay', async () => {
    const invoiceA = await billingService.generateInvoice(pscId, {
      estateId: 'estate-oderasafe',
      contractId: 'contract-oderasafe-001',
      billingPeriod: '2027-06',
      dueDate: '2027-06-25T23:59:59.000Z',
    });

    const invoiceB = await billingService.generateInvoice(pscId, {
      estateId: 'estate-oderasafe',
      contractId: 'contract-oderasafe-001',
      billingPeriod: '2027-07',
      dueDate: '2027-07-25T23:59:59.000Z',
    });

    const checkoutA = await billingService.initializeInvoicePayment(pscId, invoiceA.id, {
      email: 'finance@oderasafe.ng',
    });

    await expect(
      billingService.verifyInvoicePayment(pscId, invoiceB.id, checkoutA.reference),
    ).rejects.toThrow(BadRequestException);
  });

  it('should support two-person draft -> submit -> approve -> issue workflow and block self-approval', async () => {
    const draft = await billingService.generateInvoice(
      pscId,
      {
        estateId: 'estate-oderasafe',
        contractId: 'contract-oderasafe-001',
        billingPeriod: '2027-08',
        dueDate: '2027-08-25T23:59:59.000Z',
        asDraft: true,
      },
      'user-billing-001',
    );
    expect(draft.status).toBe('DRAFT');
    expect(draft.approvalStage).toBe('DRAFT');

    const submitted = await billingService.submitInvoice(
      pscId,
      draft.id,
      'user-billing-001',
      { notes: 'Ready for finance review' },
    );
    expect(submitted.approvalStage).toBe('PENDING_APPROVAL');

    await expect(
      billingService.approveInvoice(pscId, draft.id, 'user-billing-001'),
    ).rejects.toThrow(ForbiddenException);

    const approved = await billingService.approveInvoice(
      pscId,
      draft.id,
      'user-finance-002',
      { notes: 'Approved by finance manager' },
    );
    expect(approved.approvalStage).toBe('APPROVED');
    expect(approved.approvedByUserId).toBe('user-finance-002');

    const issued = await billingService.issueInvoice(
      pscId,
      draft.id,
      'user-billing-001',
    );
    expect(issued.status).toBe('ISSUED');
    expect(issued.approvalStage).toBe('ISSUED');
    expect(issued.issuedAt).toBeInstanceOf(Date);
  });
});
