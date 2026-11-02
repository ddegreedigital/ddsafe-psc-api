import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Invoice, InvoiceLineItem } from '../interfaces/invoice.interface';
import { GenerateInvoiceDto, RecordPaymentDto } from '../dto/invoice.dto';
import { ContractsService } from '../../contracts/services/contracts.service';

@Injectable()
export class BillingService {
  private invoices: Map<string, Invoice> = new Map();

  constructor(private readonly contractsService: ContractsService) {
    // Seed initial invoice for OderaSafe Estate (September cycle)
    const defaultPscId = 'psc-secureforce-001';
    const seedInvoice: Invoice = {
      id: 'inv-001',
      pscId: defaultPscId,
      estateId: 'estate-oderasafe',
      estateName: 'OderaSafe Estate',
      contractId: 'contract-oderasafe-001',
      contractReference: 'CNT-ODERA-2026-001',
      invoiceNumber: 'INV-ODERA-202609',
      billingPeriod: '2026-09',
      lineItems: [
        {
          description: 'Contracted Guard Force (20 Guards x 1 Month)',
          quantity: 20,
          unitPrice: 122500,
          totalAmount: 2450000,
        },
      ],
      subtotal: 2450000,
      taxAmount: 183750, // 7.5% VAT
      adjustmentAmount: 0,
      totalAmount: 2633750,
      paidAmount: 2633750,
      balanceDue: 0,
      currency: 'NGN',
      dueDate: new Date('2026-10-15'),
      status: 'PAID',
      paymentMethod: 'BANK_TRANSFER',
      paymentReference: 'TRX-FBN-20261010-0019',
      paidAt: new Date('2026-10-10'),
      issuedAt: new Date('2026-09-30'),
      createdAt: new Date('2026-09-30'),
      updatedAt: new Date('2026-10-10'),
    };

    this.invoices.set(seedInvoice.id, seedInvoice);
  }

  /**
   * Step 16: Invoice Generation & Duplicate Prevention
   */
  async generateInvoice(
    pscId: string,
    dto: GenerateInvoiceDto,
  ): Promise<Invoice> {
    // 1. Prevent duplicate invoice for same contract and billing cycle (spec line 436)
    for (const inv of this.invoices.values()) {
      if (
        inv.pscId === pscId &&
        inv.contractId === dto.contractId &&
        inv.billingPeriod === dto.billingPeriod
      ) {
        throw new ConflictException(
          `Invoice for contract ${dto.contractId} and period ${dto.billingPeriod} already exists (Invoice #: ${inv.invoiceNumber})`,
        );
      }
    }

    // 2. Fetch contract terms
    const contract = await this.contractsService.findById(pscId, dto.contractId);
    if (contract.estateId !== dto.estateId) {
      throw new BadRequestException('Contract estate does not match target estate');
    }

    const subtotal = contract.agreedFee;
    const taxRate = 0.075; // 7.5% statutory VAT
    const taxAmount = Math.round(subtotal * taxRate);
    const adjustmentAmount = dto.adjustmentAmount || 0;
    const totalAmount = subtotal + taxAmount - adjustmentAmount;

    const lineItems: InvoiceLineItem[] = [
      {
        description: `Contracted Guard Deployment (${contract.requiredGuardHeadcount} Guards - ${dto.billingPeriod})`,
        quantity: contract.requiredGuardHeadcount,
        unitPrice: Math.round(subtotal / contract.requiredGuardHeadcount),
        totalAmount: subtotal,
      },
    ];

    const cleanPeriod = dto.billingPeriod.replace('-', '');
    const invoiceNumber = `INV-${contract.contractReference}-${cleanPeriod}`;
    const id = `inv-${Date.now()}`;

    const invoice: Invoice = {
      id,
      pscId,
      estateId: dto.estateId,
      estateName: dto.estateId === 'estate-oderasafe' ? 'OderaSafe Estate' : `Estate ${dto.estateId}`,
      contractId: dto.contractId,
      contractReference: contract.contractReference,
      invoiceNumber,
      billingPeriod: dto.billingPeriod,
      lineItems,
      subtotal,
      taxAmount,
      adjustmentAmount,
      totalAmount,
      paidAmount: 0,
      balanceDue: totalAmount,
      currency: contract.currency || 'NGN',
      dueDate: new Date(dto.dueDate),
      status: 'ISSUED',
      issuedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.invoices.set(id, invoice);
    return invoice;
  }

  async recordPayment(
    pscId: string,
    invoiceId: string,
    dto: RecordPaymentDto,
  ): Promise<Invoice> {
    const invoice = await this.findById(pscId, invoiceId);

    invoice.paidAmount += dto.amount;
    invoice.balanceDue = Math.max(0, invoice.totalAmount - invoice.paidAmount);
    invoice.paymentMethod = dto.paymentMethod;
    invoice.paymentReference = dto.paymentReference;
    invoice.paidAt = new Date();

    if (invoice.balanceDue === 0) {
      invoice.status = 'PAID';
    }

    invoice.updatedAt = new Date();
    this.invoices.set(invoiceId, invoice);
    return invoice;
  }

  async listInvoices(pscId: string, estateId?: string): Promise<Invoice[]> {
    let list = Array.from(this.invoices.values()).filter((i) => i.pscId === pscId);
    if (estateId) {
      list = list.filter((i) => i.estateId === estateId);
    }
    return list.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  async findById(pscId: string, invoiceId: string): Promise<Invoice> {
    const invoice = this.invoices.get(invoiceId);
    if (!invoice || invoice.pscId !== pscId) {
      throw new NotFoundException(`Invoice with ID ${invoiceId} not found`);
    }
    return invoice;
  }
}
