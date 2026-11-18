import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class ComplianceDocumentDto {
  @ApiProperty({ example: 'NSCDC Operating Licence 2026' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'https://cdn.ddsafe.ng/docs/nscdc-2026.pdf' })
  @IsString()
  @IsNotEmpty()
  url: string;

  @ApiPropertyOptional({ example: '2028-12-31T23:59:59.000Z' })
  @IsOptional()
  @IsDateString()
  expiryDate?: string;
}

export class RegisterPscDto {
  // Company Details
  @ApiProperty({ example: 'SecureForce Security Services Ltd' })
  @IsString()
  @IsNotEmpty()
  legalCompanyName: string;

  @ApiPropertyOptional({ example: 'SecureForce PSC' })
  @IsOptional()
  @IsString()
  tradingName?: string;

  @ApiProperty({ example: 'RC-1234567', description: 'CAC registration number' })
  @IsString()
  @IsNotEmpty()
  companyRegistrationNumber: string;

  @ApiProperty({ example: 'NSCDC/SEC/2024/9981', description: 'NSCDC license number' })
  @IsString()
  @IsNotEmpty()
  nscdcLicenceNumber: string;

  @ApiPropertyOptional({ example: '2028-12-31T23:59:59.000Z', description: 'NSCDC license expiry date' })
  @IsOptional()
  @IsDateString()
  nscdcLicenceExpiryDate?: string;

  @ApiPropertyOptional({ type: [ComplianceDocumentDto], description: 'Company registration & licence compliance documents' })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ComplianceDocumentDto)
  complianceDocuments?: ComplianceDocumentDto[];

  @ApiProperty({ example: 'contact@secureforce.ng' })
  @IsEmail()
  businessEmail: string;

  @ApiProperty({ example: '+2348012345678' })
  @IsString()
  @IsNotEmpty()
  businessPhone: string;

  @ApiProperty({ example: 'Nigeria' })
  @IsString()
  @IsNotEmpty()
  country: string;

  @ApiProperty({ example: 'Lagos' })
  @IsString()
  @IsNotEmpty()
  state: string;

  @ApiProperty({ example: 'Ikeja' })
  @IsString()
  @IsNotEmpty()
  city: string;

  @ApiProperty({ example: 'Plot 14, Commercial Avenue, Ikeja' })
  @IsString()
  @IsNotEmpty()
  businessAddress: string;

  @ApiPropertyOptional({ example: '#1A365D', description: 'PSC primary brand color' })
  @IsOptional()
  @IsString()
  companyColor?: string;

  @ApiPropertyOptional({ example: 'https://cdn.ddsafe.ng/logos/secureforce.png' })
  @IsOptional()
  @IsString()
  logoUrl?: string;

  // Primary Administrator
  @ApiProperty({ example: 'John Doe' })
  @IsString()
  @IsNotEmpty()
  adminFullName: string;

  @ApiProperty({ example: 'Managing Director' })
  @IsString()
  @IsNotEmpty()
  adminJobTitle: string;

  @ApiProperty({ example: 'johndoe@secureforce.ng' })
  @IsEmail()
  adminEmail: string;

  @ApiProperty({ example: '+2348098765432' })
  @IsString()
  @IsNotEmpty()
  adminPhone: string;

  @ApiProperty({ example: 'SecureP@ssw0rd2026', minLength: 12, maxLength: 128 })
  @IsString()
  @MinLength(12)
  @MaxLength(128)
  adminPassword: string;

  @ApiPropertyOptional({ example: 'SecureP@ssw0rd2026', description: 'Must match adminPassword if provided' })
  @IsOptional()
  @IsString()
  adminPasswordConfirmation?: string;

  // Acceptance (Step 1 lines 47-48)
  @ApiProperty({ example: true })
  @IsBoolean()
  termsAccepted: boolean;

  @ApiProperty({ example: true })
  @IsBoolean()
  privacyPolicyAccepted: boolean;
}

export class UpdatePscProfileDto {
  @ApiPropertyOptional({ example: 'SecureForce Security Services Ltd' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  legalCompanyName?: string;

  @ApiPropertyOptional({ example: 'SecureForce PSC' })
  @IsOptional()
  @IsString()
  tradingName?: string;

  @ApiPropertyOptional({ example: '+2348012345678' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  businessPhone?: string;

  @ApiPropertyOptional({ example: 'Plot 14, Commercial Avenue, Ikeja' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  businessAddress?: string;

  @ApiPropertyOptional({ example: '#1A365D' })
  @IsOptional()
  @IsString()
  companyColor?: string;

  @ApiPropertyOptional({ example: 'https://cdn.ddsafe.ng/logos/secureforce.png' })
  @IsOptional()
  @IsString()
  logoUrl?: string;

  @ApiPropertyOptional({ example: 'NSCDC/SEC/2024/9981' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  nscdcLicenceNumber?: string;

  @ApiPropertyOptional({ example: '2029-12-31T23:59:59.000Z' })
  @IsOptional()
  @IsDateString()
  nscdcLicenceExpiryDate?: string;

  @ApiPropertyOptional({ type: [ComplianceDocumentDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ComplianceDocumentDto)
  complianceDocuments?: ComplianceDocumentDto[];
}

export class ActivateProductDto {
  @ApiProperty({ example: 'ANNUAL', enum: ['MONTHLY', 'ANNUAL'] })
  @IsString()
  billingFrequency: 'MONTHLY' | 'ANNUAL';

  @ApiProperty({ example: true })
  @IsBoolean()
  termsAccepted: boolean;

  @ApiPropertyOptional({ example: 'ref_pay_123456789' })
  @IsOptional()
  @IsString()
  paymentReference?: string;
}
