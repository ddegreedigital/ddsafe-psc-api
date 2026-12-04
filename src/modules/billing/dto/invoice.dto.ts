import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsDateString, IsNotEmpty, IsNumber, IsOptional, IsPositive, IsString } from 'class-validator';

export class GenerateInvoiceDto {
  @ApiProperty({ example: 'estate-oderasafe' })
  @IsString()
  @IsNotEmpty()
  estateId: string;

  @ApiProperty({ example: 'contract-oderasafe-001' })
  @IsString()
  @IsNotEmpty()
  contractId: string;

  @ApiProperty({ example: '2026-11', description: 'Billing cycle format YYYY-MM' })
  @IsString()
  @IsNotEmpty()
  billingPeriod: string;

  @ApiPropertyOptional({ example: 0, description: 'Authorized contract adjustments or SLA deductions in NGN' })
  @IsOptional()
  @IsNumber()
  adjustmentAmount?: number = 0;

  @ApiProperty({ example: '2026-11-25T23:59:59.000Z', description: 'Invoice payment due date' })
  @IsDateString()
  dueDate: string;

  @ApiPropertyOptional({
    example: false,
    description:
      'When true, creates the invoice in DRAFT status for two-person submit -> approve -> issue workflow',
  })
  @IsOptional()
  @IsBoolean()
  asDraft?: boolean;
}

export class InvoiceWorkflowActionDto {
  @ApiPropertyOptional({
    example: 'Verified shift count and VAT calculation',
    description: 'Optional audit notes for submit, approve, or issue step',
  })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class RecordPaymentDto {
  @ApiProperty({ example: 2633750, description: 'Amount paid in NGN' })
  @IsNumber()
  @IsPositive()
  amount: number;

  @ApiProperty({ example: 'BANK_TRANSFER', enum: ['BANK_TRANSFER', 'DIRECT_DEBIT', 'CHEQUE', 'PAYMENT_GATEWAY', 'PAYSTACK'] })
  @IsString()
  @IsNotEmpty()
  paymentMethod: string;

  @ApiProperty({ example: 'TRX-FBN-20261102-9988', description: 'Bank transaction or gateway reference' })
  @IsString()
  @IsNotEmpty()
  paymentReference: string;

  @ApiPropertyOptional({ example: 'Paid in full via corporate treasury transfer' })
  @IsOptional()
  @IsString()
  notes?: string;
}
