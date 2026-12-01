import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export enum MedicalSeverity {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  CRITICAL = 'CRITICAL',
}

export enum FitnessToReturn {
  FIT = 'FIT',
  LIGHT_DUTY = 'LIGHT_DUTY',
  UNFIT_ON_RECOVERY = 'UNFIT_ON_RECOVERY',
}

export enum HmoClaimStatus {
  NOT_FILED = 'NOT_FILED',
  CLAIM_SUBMITTED = 'CLAIM_SUBMITTED',
  APPROVED = 'APPROVED',
  REIMBURSED = 'REIMBURSED',
}

export enum MedicalCaseStatus {
  OPEN = 'OPEN',
  UNDER_TREATMENT = 'UNDER_TREATMENT',
  RECOVERED = 'RECOVERED',
  CLOSED = 'CLOSED',
}

export enum ComplaintCategory {
  ALLOWANCE_PAYROLL = 'ALLOWANCE_PAYROLL',
  UNIFORM_EQUIPMENT = 'UNIFORM_EQUIPMENT',
  HARASSMENT_CONDUCT = 'HARASSMENT_CONDUCT',
  POST_CONDITIONS = 'POST_CONDITIONS',
  SHIFT_FATIGUE = 'SHIFT_FATIGUE',
  HEALTH_HMO = 'HEALTH_HMO',
  OTHER = 'OTHER',
}

export enum ComplaintPriority {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  URGENT = 'URGENT',
}

export enum ComplaintStatus {
  OPEN = 'OPEN',
  IN_REVIEW = 'IN_REVIEW',
  RESOLVED = 'RESOLVED',
  ESCALATED = 'ESCALATED',
  CLOSED = 'CLOSED',
}

export class CreateMedicalIncidentDto {
  @ApiProperty({ example: 'guard-001' })
  @IsString()
  @IsNotEmpty()
  guardId: string;

  @ApiPropertyOptional({ example: 'estate-oderasafe' })
  @IsOptional()
  @IsString()
  estateId?: string;

  @ApiPropertyOptional({ example: 'site-oderasafe-main' })
  @IsOptional()
  @IsString()
  siteId?: string;

  @ApiProperty({ example: '2026-10-20T14:30:00.000Z' })
  @IsDateString()
  occurredAt: string;

  @ApiProperty({ example: 'Ankle sprain during perimeter night patrol' })
  @IsString()
  @IsNotEmpty()
  injuryOrCondition: string;

  @ApiProperty({ enum: MedicalSeverity, example: MedicalSeverity.MEDIUM })
  @IsEnum(MedicalSeverity)
  severity: MedicalSeverity;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isDutyRelated?: boolean = true;

  @ApiPropertyOptional({ example: 'Reddington Hospital Ikeja' })
  @IsOptional()
  @IsString()
  facilityName?: string;

  @ApiProperty({ example: 'X-ray cleared fracture; prescribed brace and 5 days rest' })
  @IsString()
  @IsNotEmpty()
  treatmentSummary: string;

  @ApiPropertyOptional({ example: 5, default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  daysOffRecommended?: number = 0;

  @ApiPropertyOptional({ enum: FitnessToReturn, default: FitnessToReturn.UNFIT_ON_RECOVERY })
  @IsOptional()
  @IsEnum(FitnessToReturn)
  fitnessToReturn?: FitnessToReturn = FitnessToReturn.UNFIT_ON_RECOVERY;

  @ApiPropertyOptional({ enum: HmoClaimStatus, default: HmoClaimStatus.NOT_FILED })
  @IsOptional()
  @IsEnum(HmoClaimStatus)
  hmoOrInsuranceStatus?: HmoClaimStatus = HmoClaimStatus.NOT_FILED;

  @ApiPropertyOptional({ example: 45000, default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  medicalCostAmount?: number = 0;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  documentUrl?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  evidencePhotoUrls?: string[];
}

export class UpdateMedicalIncidentDto {
  @ApiPropertyOptional({ enum: FitnessToReturn })
  @IsOptional()
  @IsEnum(FitnessToReturn)
  fitnessToReturn?: FitnessToReturn;

  @ApiPropertyOptional({ enum: HmoClaimStatus })
  @IsOptional()
  @IsEnum(HmoClaimStatus)
  hmoOrInsuranceStatus?: HmoClaimStatus;

  @ApiPropertyOptional({ enum: MedicalCaseStatus })
  @IsOptional()
  @IsEnum(MedicalCaseStatus)
  status?: MedicalCaseStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  treatmentSummary?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  medicalCostAmount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  documentUrl?: string;
}

export class CreateWelfareComplaintDto {
  @ApiPropertyOptional({
    example: 'guard-001',
    description: 'Omitted automatically when isAnonymous is true',
  })
  @IsOptional()
  @IsString()
  guardId?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isAnonymous?: boolean = false;

  @ApiProperty({ enum: ComplaintCategory, example: ComplaintCategory.POST_CONDITIONS })
  @IsEnum(ComplaintCategory)
  category: ComplaintCategory;

  @ApiPropertyOptional({ enum: ComplaintPriority, default: ComplaintPriority.MEDIUM })
  @IsOptional()
  @IsEnum(ComplaintPriority)
  priority?: ComplaintPriority = ComplaintPriority.MEDIUM;

  @ApiProperty({ example: 'Guardhouse lighting fault at North Gate' })
  @IsString()
  @IsNotEmpty()
  subject: string;

  @ApiProperty({ example: 'Security floodlight at North Gate has been out for 3 nights.' })
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  evidencePhotoUrls?: string[];
}

export class UpdateWelfareComplaintDto {
  @ApiPropertyOptional({ enum: ComplaintStatus })
  @IsOptional()
  @IsEnum(ComplaintStatus)
  status?: ComplaintStatus;

  @ApiPropertyOptional({ enum: ComplaintPriority })
  @IsOptional()
  @IsEnum(ComplaintPriority)
  priority?: ComplaintPriority;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  assignedToUserId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  resolutionNotes?: string;
}
