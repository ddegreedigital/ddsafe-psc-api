import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export enum PayrollRunStatus {
  DRAFT = 'DRAFT',
  CALCULATED = 'CALCULATED',
  PENDING_APPROVAL = 'PENDING_APPROVAL',
  APPROVED = 'APPROVED',
  PAID = 'PAID',
  CANCELLED = 'CANCELLED',
}

export class GuardPayrollAdjustmentDto {
  @ApiProperty({ example: 'guard-001' })
  @IsString()
  @IsNotEmpty()
  guardId: string;

  @ApiPropertyOptional({ example: 10000 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  bonusAmount?: number;

  @ApiPropertyOptional({ example: 2500 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  otherDeductions?: number;
}

export class CreatePayrollRunDto {
  @ApiProperty({ example: '2026-11' })
  @IsString()
  @Matches(/^\d{4}-\d{2}$/, { message: 'period must be formatted as YYYY-MM' })
  period: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  applyNhf?: boolean = false;

  @ApiPropertyOptional({ type: [GuardPayrollAdjustmentDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => GuardPayrollAdjustmentDto)
  adjustments?: GuardPayrollAdjustmentDto[];
}

export class RecalculatePayrollRunDto {
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  applyNhf?: boolean = false;

  @ApiPropertyOptional({ type: [GuardPayrollAdjustmentDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => GuardPayrollAdjustmentDto)
  adjustments?: GuardPayrollAdjustmentDto[];
}

export class MarkPayrollPaidDto {
  @ApiProperty({ example: 'NIBSS-BATCH-202611-001' })
  @IsString()
  @IsNotEmpty()
  paymentBatchRef: string;
}

export class RemitLedgerDto {
  @ApiProperty({ example: 'REM-LIRS-202611-8841' })
  @IsString()
  @IsNotEmpty()
  remittanceReference: string;

  @ApiPropertyOptional({ example: '/api/v1/uploads/files/lirs-receipt.pdf' })
  @IsOptional()
  @IsString()
  receiptDocumentUrl?: string;
}

export class QueryPayrollRunsDto {
  @ApiPropertyOptional({ example: '2026' })
  @IsOptional()
  @IsString()
  year?: string;

  @ApiPropertyOptional({ enum: PayrollRunStatus })
  @IsOptional()
  @IsEnum(PayrollRunStatus)
  status?: PayrollRunStatus;
}

export class ReopenPayrollRunDto {
  @ApiProperty({
    example: 'Correction required for guard overtime hours before bank disbursement',
    description: 'Mandatory audit reason for reopening an APPROVED or PAID payroll run',
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(5)
  reason: string;
}
