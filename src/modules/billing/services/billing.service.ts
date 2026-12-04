import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import * as crypto from 'crypto';
import { NotificationEvents } from '../../notifications/events/notification-events';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { Invoice, InvoiceLineItem, InvoiceStatus } from '../interfaces/invoice.interface';
import { GenerateInvoiceDto, InvoiceWorkflowActionDto, RecordPaymentDto } from '../dto/invoice.dto';
import { ContractsService } from '../../contracts/services/contracts.service';
import { PaystackService } from './paystack.service';
import { PscCompanyService } from '../../psc-company/services/psc-company.service';
import { RosterService } from '../../roster/services/roster.service';
import { AssignmentStatus } from '../../../common/enums/status.enum';
import {
  InitializeInvoicePaymentDto,
  InitializeSubscriptionPaymentDto,
  PaystackPaymentInitResultDto,
  PaystackPaymentVerifyResultDto,
} from '../dto/paystack.dto';

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);
  private invoices: Map<string, Invoice> = new Map();
  private settledReferences: Set<string> = new Set();
  private readonly paystackServiceInstance: PaystackService;

  constructor(
    private readonly contractsService: ContractsService,
    @Optional() private readonly paystackService?: PaystackService,
    @Optional() private readonly pscCompanyService?: PscCompanyService,
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly rosterService?: RosterService,
    @Optional() private readonly eventEmitter?: EventEmitter2,
  ) {
    this.paystackServiceInstance =
      this.paystackService || new PaystackService(new ConfigService());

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
    actorUserId?: string,
  ): Promise<Invoice> {
    // 1. Prevent duplicate invoice for same contract and billing cycle (spec line 436)
    if (this.prisma?.isDbConnected) {
      try {
        const existing = await this.prisma.pscInvoice.findFirst({
          where: { contractId: dto.contractId, billingPeriod: dto.billingPeriod },
        });
        if (existing) {
          throw new ConflictException(
            `Invoice for contract ${dto.contractId} and period ${dto.billingPeriod} already exists (Invoice #: ${existing.invoiceNumber})`,
          );
        }
      } catch (err) {
        if (err instanceof ConflictException) throw err;
      }
    }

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

    let validatedShiftsCount = 0;
    if (this.rosterService) {
      try {
        const shifts = await this.rosterService.listAssignments(pscId, {
          estateId: dto.estateId,
        });
        validatedShiftsCount = shifts.filter(
          (s) =>
            s.assignmentStatus !== AssignmentStatus.NO_SHOW &&
            s.assignmentStatus !== AssignmentStatus.REPLACED,
        ).length;
      } catch {
        // Fallback when roster not queried
      }
    }

    const lineItems: InvoiceLineItem[] = [
      {
        description:
          validatedShiftsCount > 0
            ? `Contracted Guard Deployment (${contract.requiredGuardHeadcount} Guards, ${validatedShiftsCount} Validated Shifts - ${dto.billingPeriod})`
            : `Contracted Guard Deployment (${contract.requiredGuardHeadcount} Guards - ${dto.billingPeriod})`,
        quantity: contract.requiredGuardHeadcount,
        unitPrice: Math.round(subtotal / contract.requiredGuardHeadcount),
        totalAmount: subtotal,
      },
    ];

    const cleanPeriod = dto.billingPeriod.replace(/-/g, '');
    const invoiceNumber = `INV-${contract.contractReference}-${cleanPeriod}`;
    const id = `inv-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

    const isDraft = Boolean(dto.asDraft);
    const now = new Date();
    const invoice: Invoice = {
      id,
      pscId,
      estateId: dto.estateId,
      estateName:
        dto.estateId === 'estate-oderasafe'
          ? 'OderaSafe Estate'
          : `Estate ${dto.estateId}`,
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
      status: isDraft ? 'DRAFT' : 'ISSUED',
      approvalStage: isDraft ? 'DRAFT' : 'ISSUED',
      createdByUserId: actorUserId,
      issuedAt: isDraft ? undefined : now,
      issuedByUserId: isDraft ? undefined : actorUserId,
      createdAt: now,
      updatedAt: now,
    };

    this.invoices.set(id, invoice);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscInvoice.create({
          data: {
            id,
            pscId,
            estateId: dto.estateId,
            contractId: dto.contractId,
            invoiceNumber,
            billingPeriod: dto.billingPeriod,
            subtotal,
            taxAmount,
            totalAmount,
            dueDate: new Date(dto.dueDate),
            status: isDraft ? 'DRAFT' : 'ISSUED',
          },
        });
      } catch {
        // Fallback
      }
    }

    return invoice;
  }

  async submitInvoice(
    pscId: string,
    invoiceId: string,
    actorUserId: string,
    dto?: InvoiceWorkflowActionDto,
  ): Promise<Invoice> {
    const invoice = await this.findById(pscId, invoiceId);
    const stage = invoice.approvalStage ?? invoice.status;
    if (invoice.status !== 'DRAFT' || stage !== 'DRAFT') {
      throw new BadRequestException(
        `Invoice ${invoice.invoiceNumber} cannot be submitted from stage ${stage}`,
      );
    }

    invoice.approvalStage = 'PENDING_APPROVAL';
    invoice.submittedByUserId = actorUserId;
    invoice.submittedAt = new Date();
    if (dto?.notes) invoice.approvalNotes = dto.notes;
    invoice.updatedAt = new Date();
    this.invoices.set(invoiceId, invoice);
    return invoice;
  }

  async approveInvoice(
    pscId: string,
    invoiceId: string,
    actorUserId: string,
    dto?: InvoiceWorkflowActionDto,
  ): Promise<Invoice> {
    const invoice = await this.findById(pscId, invoiceId);
    const stage = invoice.approvalStage ?? invoice.status;
    if (stage !== 'PENDING_APPROVAL') {
      throw new BadRequestException(
        `Invoice ${invoice.invoiceNumber} must be PENDING_APPROVAL before approval (current: ${stage})`,
      );
    }

    if (
      (invoice.submittedByUserId && invoice.submittedByUserId === actorUserId) ||
      (invoice.createdByUserId && invoice.createdByUserId === actorUserId)
    ) {
      throw new ForbiddenException(
        'Two-person approval required: the approver must be a different user from the creator/submitter',
      );
    }

    invoice.approvalStage = 'APPROVED';
    invoice.approvedByUserId = actorUserId;
    invoice.approvedAt = new Date();
    if (dto?.notes) invoice.approvalNotes = dto.notes;
    invoice.updatedAt = new Date();
    this.invoices.set(invoiceId, invoice);
    return invoice;
  }

  async issueInvoice(
    pscId: string,
    invoiceId: string,
    actorUserId: string,
    dto?: InvoiceWorkflowActionDto,
  ): Promise<Invoice> {
    const invoice = await this.findById(pscId, invoiceId);
    const stage = invoice.approvalStage ?? invoice.status;
    if (stage !== 'APPROVED') {
      throw new BadRequestException(
        `Invoice ${invoice.invoiceNumber} must be APPROVED before issuing (current: ${stage})`,
      );
    }

    const now = new Date();
    invoice.status = 'ISSUED';
    invoice.approvalStage = 'ISSUED';
    invoice.issuedAt = now;
    invoice.issuedByUserId = actorUserId;
    if (dto?.notes) invoice.approvalNotes = dto.notes;
    invoice.updatedAt = now;
    this.invoices.set(invoiceId, invoice);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscInvoice.update({
          where: { id: invoiceId },
          data: { status: 'ISSUED' },
        });
      } catch {
        // Fallback
      }
    }

    const recipientEmail = await this.resolveBillingRecipientEmail(
      pscId,
      invoice.estateId,
    );
    if (recipientEmail) {
      this.eventEmitter?.emit(NotificationEvents.INVOICE_ISSUED, {
        pscId,
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        estateId: invoice.estateId,
        estateName: invoice.estateName,
        recipientEmail,
        totalAmount: invoice.totalAmount,
        currency: invoice.currency,
        dueDate: invoice.dueDate,
      });
    }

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

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscInvoice.update({
          where: { id: invoiceId },
          data: {
            status: invoice.status === 'PAID' ? 'PAID' : 'ISSUED',
            paidAt: invoice.paidAt,
            paymentReference: invoice.paymentReference,
            paymentMethod: invoice.paymentMethod,
          },
        });
      } catch {
        // Fallback
      }
    }

    const recipientEmail = await this.resolveBillingRecipientEmail(
      pscId,
      invoice.estateId,
    );
    if (recipientEmail && invoice.paidAt) {
      this.eventEmitter?.emit(NotificationEvents.INVOICE_PAID, {
        pscId,
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        estateId: invoice.estateId,
        estateName: invoice.estateName,
        recipientEmail,
        amountPaid: dto.amount,
        currency: invoice.currency,
        paymentMethod: dto.paymentMethod,
        paymentReference: dto.paymentReference,
        paidAt: invoice.paidAt,
      });
    }

    return invoice;
  }

  private async resolveBillingRecipientEmail(
    pscId: string,
    estateId: string,
  ): Promise<string | undefined> {
    if (this.prisma?.isDbConnected) {
      try {
        const clientEstate = await (this.prisma as any).pscClientEstate?.findFirst({
          where: {
            pscId,
            OR: [{ hubEstateId: estateId }, { id: estateId }],
          },
          include: { client: true },
        });
        const clientEmail = clientEstate?.client?.primaryContactEmail;
        if (typeof clientEmail === 'string' && clientEmail.includes('@')) {
          return clientEmail.trim().toLowerCase();
        }
      } catch {
        // Fallback to PSC company email
      }
    }

    if (this.pscCompanyService) {
      try {
        const company = await this.pscCompanyService.findById(pscId);
        if (company?.businessEmail && company.businessEmail.includes('@')) {
          return company.businessEmail.trim().toLowerCase();
        }
      } catch {
        // Ignore missing company
      }
    }

    return undefined;
  }

  private mapFromDb(db: any): Invoice {
    const subtotal = Number(db.subtotal) || 0;
    const taxAmount = Number(db.taxAmount) || 0;
    const totalAmount = Number(db.totalAmount) || 0;
    const paidAmount = db.status === 'PAID' ? totalAmount : 0;
    const balanceDue = totalAmount - paidAmount;

    return {
      id: db.id,
      pscId: db.pscId,
      estateId: db.estateId,
      estateName:
        db.estateId === 'estate-oderasafe' ? 'OderaSafe Estate' : `Estate ${db.estateId}`,
      contractId: db.contractId,
      contractReference: 'CNT-ODERA-2026-001',
      invoiceNumber: db.invoiceNumber,
      billingPeriod: db.billingPeriod,
      dueDate: db.dueDate,
      lineItems: [
        {
          description: `Contract Services for ${db.billingPeriod}`,
          quantity: 1,
          unitPrice: subtotal,
          totalAmount: subtotal,
        },
      ],
      subtotal,
      taxAmount,
      adjustmentAmount: 0,
      totalAmount,
      paidAmount,
      balanceDue,
      currency: 'NGN',
      status: db.status as InvoiceStatus,
      paidAt: db.paidAt || undefined,
      paymentReference: db.paymentReference || undefined,
      paymentMethod: db.paymentMethod || undefined,
      issuedAt: db.createdAt,
      createdAt: db.createdAt,
      updatedAt: db.updatedAt,
    };
  }

  async listInvoices(pscId: string, estateId?: string): Promise<Invoice[]> {
    if (this.prisma?.isDbConnected) {
      try {
        const where: any = { pscId };
        if (estateId) where.estateId = estateId;
        const dbList = await this.prisma.pscInvoice.findMany({
          where,
          orderBy: { createdAt: 'desc' },
        });
        if (dbList.length > 0) {
          return dbList.map((inv) => this.invoices.get(inv.id) || this.mapFromDb(inv));
        }
      } catch {
        // Fallback
      }
    }

    let list = Array.from(this.invoices.values()).filter((i) => i.pscId === pscId);
    if (estateId) {
      list = list.filter((i) => i.estateId === estateId);
    }
    return list.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  async findById(pscId: string, invoiceId: string): Promise<Invoice> {
    const cached = this.invoices.get(invoiceId);
    if (cached && cached.pscId === pscId) {
      return cached;
    }

    if (this.prisma?.isDbConnected) {
      try {
        const dbInv = await this.prisma.pscInvoice.findFirst({
          where: { id: invoiceId, pscId },
        });
        if (dbInv) {
          const mapped = this.mapFromDb(dbInv);
          this.invoices.set(mapped.id, mapped);
          return mapped;
        }
      } catch {
        // Fallback
      }
    }

    throw new NotFoundException(`Invoice with ID ${invoiceId} not found`);
  }

  // =========================================================================
  // PAYSTACK INTEGRATION FOR BILLING
  // =========================================================================

  /**
   * Initializes a Paystack checkout session for an estate invoice payment.
   */
  async initializeInvoicePayment(
    pscId: string,
    invoiceId: string,
    dto: InitializeInvoicePaymentDto,
  ): Promise<PaystackPaymentInitResultDto> {
    const invoice = await this.findById(pscId, invoiceId);

    if (invoice.status === 'PAID' || invoice.balanceDue <= 0) {
      throw new BadRequestException('This invoice has already been fully settled');
    }

    const payableAmount = dto.amount
      ? Math.min(dto.amount, invoice.balanceDue)
      : invoice.balanceDue;

    const email = dto.email || `accounts@${invoice.estateId}.ng`;
    const reference = `PAY-INV-${invoice.invoiceNumber}-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const metadata = {
      type: 'INVOICE_PAYMENT',
      pscId,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      estateId: invoice.estateId,
      estateName: invoice.estateName,
      billingPeriod: invoice.billingPeriod,
    };

    const initResult = await this.paystackServiceInstance.initializePayment({
      email,
      amount: payableAmount,
      reference,
      callbackUrl: dto.callbackUrl,
      currency: invoice.currency || 'NGN',
      metadata,
    });

    return initResult;
  }

  /**
   * Verifies an invoice payment on Paystack and settles the balance.
   */
  async verifyInvoicePayment(
    pscId: string,
    invoiceId: string,
    reference: string,
  ): Promise<{ invoice: Invoice; paymentReceipt: PaystackPaymentVerifyResultDto }> {
    const invoice = await this.findById(pscId, invoiceId);

    // Idempotency: if already processed for this exact reference
    if (
      this.settledReferences.has(reference) ||
      (invoice.paymentReference === reference && invoice.status === 'PAID')
    ) {
      return {
        invoice,
        paymentReceipt: {
          reference,
          status: 'success',
          amount: invoice.paidAmount,
          currency: invoice.currency,
          customerEmail: `accounts@${invoice.estateId}.ng`,
          paidAt: invoice.paidAt,
          gatewayResponse: 'Transaction previously settled',
        },
      };
    }

    const verification = await this.paystackServiceInstance.verifyPayment(reference);

    if (verification.status !== 'success') {
      throw new BadRequestException(
        `Paystack payment was not successful. Current status: ${verification.status}`,
      );
    }

    // Validate metadata to prevent cross-invoice / cross-tenant reference replay
    if (
      verification.metadata?.invoiceId &&
      verification.metadata.invoiceId !== invoiceId
    ) {
      throw new BadRequestException(
        `Payment reference ${reference} belongs to a different invoice`,
      );
    }
    if (verification.metadata?.pscId && verification.metadata.pscId !== pscId) {
      throw new BadRequestException(
        `Payment reference ${reference} does not match the specified PSC`,
      );
    }

    this.settledReferences.add(reference);

    // Settle invoice with the verified amount
    const updatedInvoice = await this.recordPayment(pscId, invoiceId, {
      amount: verification.amount,
      paymentMethod: 'PAYSTACK',
      paymentReference: reference,
      notes: `Settled via Paystack (${verification.channel || 'gateway'})`,
    });

    return {
      invoice: updatedInvoice,
      paymentReceipt: verification,
    };
  }

  /**
   * Initializes a Paystack checkout session for PSC Multi-Site Product Activation (Step 3).
   */
  async initializeSubscriptionPayment(
    dto: InitializeSubscriptionPaymentDto,
  ): Promise<PaystackPaymentInitResultDto> {
    if (this.pscCompanyService) {
      const company = await this.pscCompanyService.findById(dto.pscId);
      if (!company.eligibleForMultiSite) {
        throw new BadRequestException(
          'PSC is not eligible for multi-site product activation (at least 3 verified estates required)',
        );
      }
    }

    const fee = this.paystackServiceInstance.getSubscriptionFee(dto.billingFrequency);
    const reference = `PAY-SUB-${dto.pscId}-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const metadata = {
      type: 'PSC_PRODUCT_ACTIVATION',
      pscId: dto.pscId,
      billingFrequency: dto.billingFrequency,
    };

    return await this.paystackServiceInstance.initializePayment({
      email: dto.email,
      amount: fee,
      reference,
      callbackUrl: dto.callbackUrl,
      currency: 'NGN',
      metadata,
    });
  }

  /**
   * Verifies Paystack payment and activates the PSC Multi-Site Product subscription.
   */
  async verifySubscriptionPayment(
    pscId: string,
    reference: string,
  ): Promise<{ activated: boolean; company: any; paymentReceipt: PaystackPaymentVerifyResultDto }> {
    const verification = await this.paystackServiceInstance.verifyPayment(reference);

    if (verification.status !== 'success') {
      throw new BadRequestException(
        `Paystack subscription payment verification failed (status: ${verification.status})`,
      );
    }

    if (verification.metadata?.pscId && verification.metadata.pscId !== pscId) {
      throw new BadRequestException(
        `Payment reference ${reference} does not belong to PSC ${pscId}`,
      );
    }
    if (
      verification.metadata?.type &&
      verification.metadata.type !== 'PSC_PRODUCT_ACTIVATION' &&
      verification.metadata.type !== 'PRODUCT_ACTIVATION'
    ) {
      throw new BadRequestException(
        `Payment reference ${reference} is not a subscription activation transaction`,
      );
    }

    const billingFrequency: 'MONTHLY' | 'ANNUAL' =
      verification.metadata?.billingFrequency === 'MONTHLY'
        ? 'MONTHLY'
        : 'ANNUAL';

    const requiredFee = this.paystackServiceInstance.getSubscriptionFee(billingFrequency);
    if (verification.amount < requiredFee) {
      throw new BadRequestException(
        `Insufficient subscription payment amount: expected ${requiredFee}, received ${verification.amount}`,
      );
    }

    this.settledReferences.add(reference);

    let company: any = null;
    if (this.pscCompanyService) {
      company = await this.pscCompanyService.activateProduct(pscId, {
        billingFrequency,
        termsAccepted: true,
        paymentReference: reference,
      });
    }

    const subEmail =
      verification.customerEmail || company?.businessEmail || undefined;
    if (subEmail) {
      this.eventEmitter?.emit(NotificationEvents.SUBSCRIPTION_PAID, {
        pscId,
        legalCompanyName: company?.legalCompanyName,
        recipientEmail: subEmail,
        billingFrequency,
        amountPaid: verification.amount,
        currency: verification.currency || 'NGN',
        paymentReference: reference,
        paidAt: verification.paidAt || new Date(),
      });
    }

    return {
      activated: true,
      company,
      paymentReceipt: verification,
    };
  }

  /**
   * Handles incoming Paystack webhook events (e.g. charge.success).
   */
  async handleWebhook(
    signature: string,
    payload: any,
    rawBody?: Buffer | string,
  ): Promise<{ received: boolean; processed: boolean; event: string }> {
    const isValid = this.paystackServiceInstance.verifyWebhookSignature(
      signature,
      rawBody || payload,
    );

    if (!isValid) {
      this.logger.warn('Rejected Paystack webhook: signature verification failed');
      throw new BadRequestException('Invalid Paystack webhook signature');
    }

    const event = payload?.event;
    const data = payload?.data;
    let processed = false;

    this.logger.log(`Received verified Paystack webhook event: ${event}`);

    if (event === 'charge.success' && data) {
      const reference = data.reference;
      const amountInNgn = (data.amount || 0) / 100;
      const metadata = data.metadata || {};

      // Idempotency guard against duplicate webhook delivery or prior verifyPayment call
      if (reference && this.settledReferences.has(reference)) {
        this.logger.log(`Skipping already-settled Paystack reference: ${reference}`);
        return {
          received: true,
          processed: false,
          event,
        };
      }

      this.paystackServiceInstance.upsertTransaction(reference, {
        amount: amountInNgn,
        currency: data.currency || 'NGN',
        status: 'SUCCESS',
        type: metadata.type || 'INVOICE_PAYMENT',
        pscId: metadata.pscId || 'default-psc',
        invoiceId: metadata.invoiceId,
        customerEmail: data.customer?.email,
        paidAt: data.paid_at ? new Date(data.paid_at) : new Date(),
        metadata,
      });

      // Case A: Invoice Payment
      if (metadata.type === 'INVOICE_PAYMENT' && metadata.invoiceId) {
        try {
          const pscId = metadata.pscId || 'psc-secureforce-001';
          if (reference) {
            this.settledReferences.add(reference);
          }
          await this.recordPayment(pscId, metadata.invoiceId, {
            amount: amountInNgn,
            paymentMethod: 'PAYSTACK',
            paymentReference: reference,
            notes: `Auto-reconciled via Paystack Webhook (${data.channel || 'charge'})`,
          });
          processed = true;
          this.logger.log(`Reconciled invoice ${metadata.invoiceId} via webhook`);
        } catch (err: any) {
          this.logger.warn(`Webhook invoice settlement notice: ${err.message}`);
        }
      }

      // Case B: PSC Multi-Site Product Activation
      if (
        (metadata.type === 'PSC_PRODUCT_ACTIVATION' ||
          metadata.type === 'PRODUCT_ACTIVATION') &&
        metadata.pscId &&
        this.pscCompanyService
      ) {
        try {
          if (reference) {
            this.settledReferences.add(reference);
          }
          await this.pscCompanyService.activateProduct(metadata.pscId, {
            billingFrequency: metadata.billingFrequency || 'ANNUAL',
            termsAccepted: true,
            paymentReference: reference,
          });
          processed = true;
          this.logger.log(`Activated PSC ${metadata.pscId} multi-site product via webhook`);
        } catch (err: any) {
          this.logger.warn(`Webhook PSC activation notice: ${err.message}`);
        }
      }
    }

    return {
      received: true,
      processed,
      event,
    };
  }

  /**
   * Returns list of Paystack transactions.
   */
  listTransactions(pscId?: string) {
    return this.paystackServiceInstance.listTransactions(pscId);
  }
}
