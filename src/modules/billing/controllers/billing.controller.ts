import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { BillingService } from '../services/billing.service';
import { GenerateInvoiceDto, RecordPaymentDto } from '../dto/invoice.dto';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';

@ApiTags('Contracts & Billing')
@ApiBearerAuth()
@Controller('billing')
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  @Post('invoices')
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
  ) {
    const invoice = await this.billingService.generateInvoice(pscId, dto);
    return new ApiResponseDto(invoice, 'Invoice generated and issued successfully');
  }

  @Get('invoices')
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
  @ApiOperation({ summary: 'Get Invoice Details & Breakdown' })
  async getInvoice(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') invoiceId: string,
  ) {
    const invoice = await this.billingService.findById(pscId, invoiceId);
    return new ApiResponseDto(invoice, 'Invoice details fetched');
  }

  @Patch('invoices/:id/payment')
  @ApiOperation({
    summary: 'Record Invoice Payment (Step 16)',
    description: 'Updates invoice payment status, records transaction reference, and clears balances.',
  })
  async recordPayment(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') invoiceId: string,
    @Body() dto: RecordPaymentDto,
  ) {
    const invoice = await this.billingService.recordPayment(pscId, invoiceId, dto);
    return new ApiResponseDto(invoice, 'Payment recorded successfully');
  }
}
