import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export enum NdpaChecklistStatus {
  COMPLIANT = 'COMPLIANT',
  IN_PROGRESS = 'IN_PROGRESS',
  NON_COMPLIANT = 'NON_COMPLIANT',
  NOT_APPLICABLE = 'NOT_APPLICABLE',
}

export enum PostTerminationAction {
  ARCHIVE_ENCRYPTED = 'ARCHIVE_ENCRYPTED',
  ANONYMIZE = 'ANONYMIZE',
  PURGE_AFTER_GRACE_PERIOD = 'PURGE_AFTER_GRACE_PERIOD',
}

export enum NdpaBreachSeverity {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  CRITICAL = 'CRITICAL',
}

export enum NdpaBreachStatus {
  OPEN = 'OPEN',
  CONTAINED = 'CONTAINED',
  REPORTED_TO_NDPC = 'REPORTED_TO_NDPC',
  CLOSED = 'CLOSED',
}

export class UpdateNdpaChecklistItemDto {
  @ApiProperty({ enum: NdpaChecklistStatus, example: NdpaChecklistStatus.COMPLIANT })
  @IsEnum(NdpaChecklistStatus)
  status: NdpaChecklistStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  evidenceDocumentUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  dpoNotes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  nextReviewDue?: string;
}

export class UpsertNdpaRetentionDto {
  @ApiPropertyOptional({ example: 365, default: 365 })
  @IsOptional()
  @IsInt()
  @Min(30)
  rosterLogsRetentionDays?: number = 365;

  @ApiPropertyOptional({ example: 730, default: 730 })
  @IsOptional()
  @IsInt()
  @Min(30)
  incidentLogsRetentionDays?: number = 730;

  @ApiPropertyOptional({ example: 1095, default: 1095 })
  @IsOptional()
  @IsInt()
  @Min(30)
  auditEvidenceRetentionDays?: number = 1095;

  @ApiPropertyOptional({
    enum: PostTerminationAction,
    default: PostTerminationAction.ARCHIVE_ENCRYPTED,
  })
  @IsOptional()
  @IsEnum(PostTerminationAction)
  postTerminationAction?: PostTerminationAction =
    PostTerminationAction.ARCHIVE_ENCRYPTED;

  @ApiPropertyOptional({ example: 30, default: 30 })
  @IsOptional()
  @IsInt()
  @Min(0)
  gracePeriodDays?: number = 30;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  legalHoldActive?: boolean = false;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  decisionRationale?: string;
}

export class CreateNdpaBreachDto {
  @ApiPropertyOptional({ example: 'estate-oderasafe' })
  @IsOptional()
  @IsString()
  estateId?: string;

  @ApiProperty({ example: 'Unauthorized export of guard gate logbook' })
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiProperty({ example: '2026-11-01T10:00:00Z' })
  @IsDateString()
  discoveredAt: string;

  @ApiPropertyOptional({ example: '2026-11-01T08:30:00Z' })
  @IsOptional()
  @IsDateString()
  occurredAt?: string;

  @ApiProperty({ enum: NdpaBreachSeverity, example: NdpaBreachSeverity.HIGH })
  @IsEnum(NdpaBreachSeverity)
  severity: NdpaBreachSeverity;

  @ApiProperty({ type: [String], example: ['GUARD_PHONE_NUMBERS', 'GATE_LOGS'] })
  @IsArray()
  @IsString({ each: true })
  affectedDataCategories: string[];

  @ApiProperty({ example: 25 })
  @IsInt()
  @Min(0)
  estimatedDataSubjectsCount: number;

  @ApiProperty({ example: 'Lost unencrypted patrol tablet at North Gate.' })
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  requiresNdpcNotification?: boolean = true;
}

export class UpdateNdpaBreachDto {
  @ApiPropertyOptional({ enum: NdpaBreachStatus })
  @IsOptional()
  @IsEnum(NdpaBreachStatus)
  status?: NdpaBreachStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  rootCause?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  containmentMeasures?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  reportedToNdpcAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  ndpcSubmissionRef?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  notifiedEstateAdminAt?: string;
}
