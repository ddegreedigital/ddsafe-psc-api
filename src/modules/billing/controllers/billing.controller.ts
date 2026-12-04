import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  RawBodyRequest,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { BillingService } from '../services/billing.service';
import {
  GenerateInvoiceDto,
  InvoiceWorkflowActionDto,
  RecordPaymentDto,
} from '../dto/invoice.dto';
import {
  CurrentUser,
  CurrentUserPayload,
} from '../../../common/decorators/current-user.decorator';
import {
  InitializeInvoicePaymentDto,
  InitializeSubscriptionPaymentDto,
  PaystackPaymentInitResultDto,
  PaystackPaymentVerifyResultDto,
} from '../dto/paystack.dto';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { Public } from '../../../common/decorators/public.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '../../../common/enums/role.enum';

@ApiTags('Contracts & Billing')
@ApiBearerAuth()
@Controller('billing')
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  @Post('invoices')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Generate Estate Client Invoice (Step 16)',
    description:
      'Calculates deployment charges from contract terms, adds VAT (7.5%), deducts adjustments, generates unique invoice reference, and prevents duplicate invoices for the same cycle.',
  })
  @ApiResponse({ status: 201, description: 'Invoice generated and issued' })
  @ApiResponse({ status: 409, description: 'Invoice for this period already exists' })
  async generateInvoice(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: GenerateInvoiceDto,
    @CurrentUser() user?: CurrentUserPayload,
  ) {
    const invoice = await this.billingService.generateInvoice(
      user?.pscId || pscId,
      dto,
      user?.id,
    );
    return new ApiResponseDto(
      invoice,
      dto.asDraft
        ? 'Draft invoice created successfully'
        : 'Invoice generated and issued successfully',
    );
  }

  @Patch('invoices/:id/submit')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Submit a DRAFT invoice for two-person approval',
  })
  async submitInvoice(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') invoiceId: string,
    @Body() dto: InvoiceWorkflowActionDto,
    @CurrentUser() user?: CurrentUserPayload,
  ) {
    const invoice = await this.billingService.submitInvoice(
      user?.pscId || pscId,
      invoiceId,
      user?.id || 'system-submitter',
      dto,
    );
    return new ApiResponseDto(invoice, 'Invoice submitted for approval');
  }

  @Patch('invoices/:id/approve')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Approve a submitted invoice (two-person separation of duties enforced)',
  })
  async approveInvoice(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') invoiceId: string,
    @Body() dto: InvoiceWorkflowActionDto,
    @CurrentUser() user?: CurrentUserPayload,
  ) {
    const invoice = await this.billingService.approveInvoice(
      user?.pscId || pscId,
      invoiceId,
      user?.id || 'system-approver',
      dto,
    );
    return new ApiResponseDto(invoice, 'Invoice approved');
  }

  @Patch('invoices/:id/issue')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Issue an approved invoice to the estate client',
  })
  async issueInvoice(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') invoiceId: string,
    @Body() dto: InvoiceWorkflowActionDto,
    @CurrentUser() user?: CurrentUserPayload,
  ) {
    const invoice = await this.billingService.issueInvoice(
      user?.pscId || pscId,
      invoiceId,
      user?.id || 'system-issuer',
      dto,
    );
    return new ApiResponseDto(invoice, 'Invoice issued successfully');
  }

  @Get('invoices')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'List Invoices',
    description: 'Retrieves issued invoices, payment status, and outstanding balances.',
  })
  @ApiQuery({ name: 'estateId', required: false })
  async listInvoices(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query('estateId') estateId?: string,
  ) {
    const invoices = await this.billingService.listInvoices(pscId, estateId);
    return new ApiResponseDto(invoices, 'Invoices fetched successfully');
  }

  @Get('invoices/:id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Get Invoice Details & Breakdown' })
  async getInvoice(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') invoiceId: string,
  ) {
    const invoice = await this.billingService.findById(pscId, invoiceId);
    return new ApiResponseDto(invoice, 'Invoice details fetched');
  }

  @Patch('invoices/:id/payment')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Record Invoice Payment (Manual / Direct)',
    description:
      'Manually updates invoice payment status, records transaction reference (e.g. treasury bank transfer), and clears balances.',
  })
  async recordPayment(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') invoiceId: string,
    @Body() dto: RecordPaymentDto,
  ) {
    const invoice = await this.billingService.recordPayment(pscId, invoiceId, dto);
    return new ApiResponseDto(invoice, 'Payment recorded successfully');
  }

  // =========================================================================
  // PAYSTACK BILLING ENDPOINTS
  // =========================================================================

  @Post('invoices/:id/initialize-payment')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Initialize Paystack Checkout for Invoice Payment (Step 16)',
    description:
      'Creates a secure Paystack checkout session for an estate client to pay their security contract deployment invoice online.',
  })
  @ApiParam({ name: 'id', description: 'Invoice ID to pay' })
  @ApiResponse({
    status: 201,
    description: 'Checkout initialized successfully',
    type: PaystackPaymentInitResultDto,
  })
  async initializeInvoicePayment(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') invoiceId: string,
    @Body() dto: InitializeInvoicePaymentDto,
  ) {
    const result = await this.billingService.initializeInvoicePayment(
      pscId,
      invoiceId,
      dto,
    );
    return new ApiResponseDto(result, 'Paystack payment checkout session initialized');
  }

  @Get('invoices/:id/verify-payment/:reference')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Verify Paystack Payment for Invoice (Step 16)',
    description:
      'Queries Paystack API to verify transaction reference. Upon confirmation, marks invoice as PAID, settles balance, and issues payment receipt.',
  })
  @ApiParam({ name: 'id', description: 'Invoice ID' })
  @ApiParam({ name: 'reference', description: 'Paystack payment transaction reference' })
  @ApiResponse({
    status: 200,
    description: 'Payment verified and invoice settled',
  })
  async verifyInvoicePayment(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') invoiceId: string,
    @Param('reference') reference: string,
  ) {
    const result = await this.billingService.verifyInvoicePayment(
      pscId,
      invoiceId,
      reference,
    );
    return new ApiResponseDto(result, 'Invoice payment verified and balance cleared');
  }

  @Post('subscription/initialize')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Initialize Paystack Checkout for PSC Multi-Site Product Activation (Step 3)',
    description:
      'Initiates an online Paystack payment session for an eligible PSC to activate their multi-site platform license (Monthly or Annual frequency).',
  })
  @ApiResponse({
    status: 201,
    description: 'Subscription checkout session created',
    type: PaystackPaymentInitResultDto,
  })
  async initializeSubscriptionPayment(
    @Body() dto: InitializeSubscriptionPaymentDto,
  ) {
    const result = await this.billingService.initializeSubscriptionPayment(dto);
    return new ApiResponseDto(result, 'Subscription payment initialized on Paystack');
  }

  @Get('subscription/verify/:reference')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  async verifySubscriptionPayment(
    @Query('pscId') pscId: string,
    @Param('reference') reference: string,
  ) {
    const result = await this.billingService.verifySubscriptionPayment(
      pscId,
      reference,
    );
    return new ApiResponseDto(
      result,
      'Subscription payment verified. Multi-site product workspace activated.',
    );
  }

  @Public()
  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Paystack Webhook Endpoint',
    description:
      'Receives and reconciles asynchronous Paystack events (e.g. charge.success) with cryptographic HMAC-SHA512 signature verification.',
  })
  @ApiResponse({ status: 200, description: 'Webhook processed successfully' })
  async handleWebhook(
    @Headers('x-paystack-signature') signature: string,
    @Body() payload: any,
    @Req() req?: RawBodyRequest<Request>,
  ) {
    const result = await this.billingService.handleWebhook(
      signature,
      payload,
      req?.rawBody,
    );
    return result;
  }

  @Get('transactions')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'List Paystack Gateway Transactions',
    description: 'Audits payment gateway activity, statuses, and transaction references.',
  })
  @ApiQuery({ name: 'pscId', required: false })
  async listTransactions(@Query('pscId') pscId?: string) {
    const txs = this.billingService.listTransactions(pscId);
    return new ApiResponseDto(txs, 'Paystack transactions fetched');
  }
}
