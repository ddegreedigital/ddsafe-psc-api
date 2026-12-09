import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class SecurityPostRequirementDto {
  @ApiProperty({ example: 'Main Gate Access Post' })
  @IsString()
  @IsNotEmpty()
  postName: string;

  @ApiProperty({ example: 4, description: 'Number of guards assigned across shifts' })
  @IsNumber()
  @IsPositive()
  headcount: number;
}

export class ContractSlaDto {
  @ApiProperty({ example: 98.0, minimum: 0, maximum: 100, description: 'Minimum attendance SLA compliance %' })
  @IsNumber()
  @Min(0)
  @Max(100)
  minAttendanceRatePercent: number;

  @ApiProperty({ example: 5, description: 'Maximum acceptable response time to incidents/SOS in minutes' })
  @IsNumber()
  @IsPositive()
  incidentResponseTimeMinutes: number;

  @ApiProperty({ example: 95.0, minimum: 0, maximum: 100, description: 'Mandatory checkpoint patrol coverage %' })
  @IsNumber()
  @Min(0)
  @Max(100)
  patrolCoveragePercent: number;

  @ApiPropertyOptional({ example: 'Immediate backup dispatch required if checkpoint scan delayed >15m' })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateContractDto {
  @ApiProperty({
    example: 'estate-oderasafe',
    description:
      'Target Estate, PSC CRM client estate/branch (PscClientEstate.id), or non-estate client/firm identifier (e.g., bank branch or corporate site)',
  })
  @IsString()
  @IsNotEmpty()
  estateId: string;

  @ApiProperty({ example: 'CNT-ODERA-2026-001', description: 'Official contract reference code' })
  @IsString()
  @IsNotEmpty()
  contractReference: string;

  @ApiProperty({ example: '2026-11-01T00:00:00.000Z' })
  @IsDateString()
  startDate: string;

  @ApiProperty({ example: '2027-10-31T23:59:59.000Z' })
  @IsDateString()
  endDate: string;

  @ApiProperty({ example: 20, description: 'Total required guard headcount across all posts and shifts' })
  @IsNumber()
  @IsPositive()
  requiredGuardHeadcount: number;

  @ApiProperty({
    example: ['DAY_12HR', 'NIGHT_12HR'],
    isArray: true,
    description: 'Agreed shift patterns',
  })
  @IsArray()
  @IsString({ each: true })
  shiftPatterns: string[];

  @ApiProperty({ type: [SecurityPostRequirementDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SecurityPostRequirementDto)
  securityPostRequirements: SecurityPostRequirementDto[];

  @ApiProperty({ type: ContractSlaDto })
  @ValidateNested()
  @Type(() => ContractSlaDto)
  serviceLevelAgreements: ContractSlaDto;

  @ApiProperty({
    example: ['srv-001', 'srv-002', 'srv-003'],
    isArray: true,
    description: 'Selected service category IDs from the PSC Service Catalog',
  })
  @IsArray()
  @IsString({ each: true })
  serviceCategoryIds: string[];

  @ApiPropertyOptional({ example: 2450000, description: 'Agreed fee per billing cycle in NGN (auto-calculated from service categories if omitted)' })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  agreedFee?: number;

  @ApiPropertyOptional({ example: 'NGN', default: 'NGN' })
  @IsOptional()
  @IsString()
  currency?: string = 'NGN';

  @ApiProperty({ example: 'PER_DEPLOYED_GUARD', enum: ['PER_DEPLOYED_GUARD', 'FIXED_RETAINER', 'HOURLY_ACTUALS'] })
  @IsString()
  @IsNotEmpty()
  billingMethod: string;

  @ApiProperty({ example: 'MONTHLY', enum: ['MONTHLY', 'QUARTERLY', 'ANNUAL'] })
  @IsString()
  @IsNotEmpty()
  billingFrequency: string;
}

export class RenewContractDto {
  @ApiProperty({ example: '2028-10-31T23:59:59.000Z', description: 'New contract expiration date' })
  @IsDateString()
  newEndDate: string;

  @ApiPropertyOptional({ example: 2700000, description: 'Revised agreed fee for renewal period' })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  revisedAgreedFee?: number;
}

export class TerminateContractDto {
  @ApiProperty({ example: 'Mutual termination at end of fiscal term', description: 'Reason for termination' })
  @IsString()
  @IsNotEmpty()
  terminationReason: string;

  @ApiPropertyOptional({ example: '2026-12-31T23:59:59.000Z' })
  @IsOptional()
  @IsDateString()
  effectiveDate?: string;
}

export class RequestContractTerminationDto {
  @ApiProperty({
    example: 'Switching security provider at end of quarter',
    description: 'Client reason for requesting contract termination',
  })
  @IsString()
  @IsNotEmpty()
  reason: string;

  @ApiPropertyOptional({
    example: '2026-12-31T23:59:59.000Z',
    description: 'Preferred effective termination date',
  })
  @IsOptional()
  @IsDateString()
  preferredEndDate?: string;
}

export class ReviewTerminationRequestDto {
  @ApiProperty({
    example: 'APPROVED',
    enum: ['APPROVED', 'REJECTED'],
    description: 'PSC Admin review decision for the termination request',
  })
  @IsIn(['APPROVED', 'REJECTED'])
  status: 'APPROVED' | 'REJECTED';

  @ApiPropertyOptional({
    example: 'Termination approved effective end of billing cycle',
    description: 'Optional review notes or rejection rationale',
  })
  @IsOptional()
  @IsString()
  reviewNotes?: string;

  @ApiPropertyOptional({
    example: '2026-12-31T23:59:59.000Z',
    description:
      'Optional effective termination date when APPROVED (defaults to request preferredEndDate or current timestamp)',
  })
  @IsOptional()
  @IsDateString()
  effectiveDate?: string;
}
