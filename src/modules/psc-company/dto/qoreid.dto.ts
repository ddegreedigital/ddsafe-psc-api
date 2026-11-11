import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';
import type { QoreIdVerificationTier } from '../interfaces/qoreid.interface';

export class VerifyPscCacDto {
  @ApiPropertyOptional({
    example: 'RC-1234567',
    description:
      'Optional CAC registration number override. Defaults to the companyRegistrationNumber stored on the PSC profile.',
  })
  @IsOptional()
  @IsString()
  regNumber?: string;

  @ApiPropertyOptional({
    example: 'basic',
    enum: ['basic', 'premium'],
    description:
      'QoreID CAC verification tier: basic (/v1/ng/identities/cac-basic) or premium (/v2/ng/identities/cac-premium)',
  })
  @IsOptional()
  @IsIn(['basic', 'premium'])
  tier?: QoreIdVerificationTier;
}

export class QoreIdCacVerificationResponseDto {
  @ApiProperty({ example: 'QoreId' })
  provider: string;

  @ApiProperty({ example: 'QORE-CAC-1731316956000-A1B2C3D4' })
  reference: string;

  @ApiProperty({ example: 'VERIFIED', enum: ['PENDING', 'VERIFIED', 'REJECTED', 'FAILED'] })
  status: string;

  @ApiProperty({ example: 'verified', enum: ['verified', 'unverified', 'pending', 'failed'] })
  cacCheck: string;

  @ApiProperty({ example: true })
  nameMatch: boolean;

  @ApiProperty({ example: true })
  companyStatusActive: boolean;
}

