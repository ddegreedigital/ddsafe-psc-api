import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUrl,
} from 'class-validator';

export class InitializeInvoicePaymentDto {
  @ApiPropertyOptional({
    example: 'billing@oderasafe.ng',
    description: 'Email address of the estate representative making the payment',
  })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({
    example: 2633750,
    description: 'Amount to pay in NGN. If omitted, defaults to the full invoice balanceDue.',
  })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  amount?: number;

  @ApiPropertyOptional({
    example: 'https://psc.ddsafe.ng/billing/receipt?cycle=2026-11',
    description: 'Custom URL to redirect user after completing Paystack checkout',
  })
  @IsOptional()
  @IsUrl({ require_tld: false })
  callbackUrl?: string;
}

export class InitializeSubscriptionPaymentDto {
  @ApiProperty({
    example: 'psc-secureforce-001',
    description: 'PSC company ID activating multi-site product',
  })
  @IsString()
  @IsNotEmpty()
  pscId: string;

  @ApiProperty({
    example: 'ANNUAL',
    enum: ['MONTHLY', 'ANNUAL'],
    description: 'Subscription billing frequency for PSC multi-site platform',
  })
  @IsIn(['MONTHLY', 'ANNUAL'])
  billingFrequency: 'MONTHLY' | 'ANNUAL';

  @ApiProperty({
    example: 'admin@secureforce.ng',
    description: 'PSC administrator email for billing receipts',
  })
  @IsEmail()
  email: string;

  @ApiPropertyOptional({
    example: 'https://psc.ddsafe.ng/onboarding/activation-success',
    description: 'Custom URL to redirect user after completing Paystack checkout',
  })
  @IsOptional()
  @IsUrl({ require_tld: false })
  callbackUrl?: string;
}

export class PaystackPaymentInitResultDto {
  @ApiProperty({ example: 'https://checkout.paystack.com/0123456789' })
  authorizationUrl: string;

  @ApiProperty({ example: '0123456789' })
  accessCode: string;

  @ApiProperty({ example: 'PAY-INV-CNT-ODERA-2026-001-202611-1730000000' })
  reference: string;

  @ApiProperty({ example: 2633750, description: 'Amount in NGN' })
  amount: number;

  @ApiProperty({ example: 'NGN' })
  currency: string;
}

export class PaystackPaymentVerifyResultDto {
  @ApiProperty({ example: 'PAY-INV-CNT-ODERA-2026-001-202611-1730000000' })
  reference: string;

  @ApiProperty({ example: 'success', enum: ['success', 'failed', 'abandoned'] })
  status: string;

  @ApiProperty({ example: 2633750 })
  amount: number;

  @ApiProperty({ example: 'NGN' })
  currency: string;

  @ApiProperty({ example: 'card' })
  channel?: string;

  @ApiProperty({ example: 'billing@oderasafe.ng' })
  customerEmail: string;

  @ApiPropertyOptional({ example: 'Successful' })
  gatewayResponse?: string;

  @ApiPropertyOptional()
  paidAt?: Date;
}

