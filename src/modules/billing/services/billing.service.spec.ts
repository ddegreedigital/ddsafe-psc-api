import { BillingService } from './billing.service';
import { ContractsService } from '../../contracts/services/contracts.service';
import { ConflictException } from '@nestjs/common';

describe('BillingService - Invoice Generation, VAT & Duplicate Prevention', () => {
  let billingService: BillingService;
  let contractsService: ContractsService;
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

    billingService = new BillingService(contractsService);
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
});
