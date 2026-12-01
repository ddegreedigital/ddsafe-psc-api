import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export enum SlaMetricType {
  ATTENDANCE = 'ATTENDANCE',
  INCIDENT_RESPONSE = 'INCIDENT_RESPONSE',
  PATROL_COVERAGE = 'PATROL_COVERAGE',
  UNCOVERED_SHIFT = 'UNCOVERED_SHIFT',
  AUDIT_NON_COMPLIANCE = 'AUDIT_NON_COMPLIANCE',
}

export enum SlaBreachSeverity {
  MINOR = 'MINOR',
  MAJOR = 'MAJOR',
  CRITICAL = 'CRITICAL',
}

export enum SlaBreachStatus {
  OPEN = 'OPEN',
  ACKNOWLEDGED = 'ACKNOWLEDGED',
  REMEDIATED = 'REMEDIATED',
  WAIVED = 'WAIVED',
  PENALTY_APPLIED = 'PENALTY_APPLIED',
}

export class UpsertSlaPolicyDto {
  @ApiProperty({ example: 98.0 })
  @IsNumber()
  @Min(0)
  @Max(100)
  minAttendanceRatePercent: number;

  @ApiProperty({ example: 5 })
  @IsInt()
  @Min(1)
  incidentResponseTimeMinutes: number;

  @ApiProperty({ example: 95.0 })
  @IsNumber()
  @Min(0)
  @Max(100)
  patrolCoveragePercent: number;

  @ApiPropertyOptional({ example: 60, default: 60 })
  @IsOptional()
  @IsInt()
  @Min(1)
  maxReliefDispatchMinutes?: number = 60;

  @ApiPropertyOptional({ example: 2.5, default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  penaltyRatePercent?: number = 0;

  @ApiPropertyOptional({ example: 'Updated quarterly SLA targets' })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class PatchSlaPolicyDto {
  @ApiPropertyOptional({ example: 98.5 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  minAttendanceRatePercent?: number;

  @ApiPropertyOptional({ example: 5 })
  @IsOptional()
  @IsInt()
  @Min(1)
  incidentResponseTimeMinutes?: number;

  @ApiPropertyOptional({ example: 96.0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  patrolCoveragePercent?: number;

  @ApiPropertyOptional({ example: 45 })
  @IsOptional()
  @IsInt()
  @Min(1)
  maxReliefDispatchMinutes?: number;

  @ApiPropertyOptional({ example: 5.0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  penaltyRatePercent?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateSlaBreachDto {
  @ApiProperty({ example: 'estate-oderasafe' })
  @IsString()
  @IsNotEmpty()
  estateId: string;

  @ApiProperty({ example: 'contract-oderasafe-001' })
  @IsString()
  @IsNotEmpty()
  contractId: string;

  @ApiProperty({ enum: SlaMetricType, example: SlaMetricType.ATTENDANCE })
  @IsEnum(SlaMetricType)
  metricType: SlaMetricType;

  @ApiProperty({ enum: SlaBreachSeverity, example: SlaBreachSeverity.MAJOR })
  @IsEnum(SlaBreachSeverity)
  severity: SlaBreachSeverity;

  @ApiProperty({ example: 98.0 })
  @IsNumber()
  targetThreshold: number;

  @ApiProperty({ example: 91.5 })
  @IsNumber()
  actualMeasuredValue: number;

  @ApiPropertyOptional({ example: '2026-10-25T08:00:00Z' })
  @IsOptional()
  @IsDateString()
  occurredAt?: string;

  @ApiProperty({ example: 'Night shift attendance dropped below 98% threshold' })
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiPropertyOptional({ example: 50000 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  penaltyAmount?: number;
}

export class UpdateSlaBreachDto {
  @ApiPropertyOptional({ enum: SlaBreachStatus })
  @IsOptional()
  @IsEnum(SlaBreachStatus)
  status?: SlaBreachStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  rootCause?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  correctiveAction?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  penaltyAmount?: number;
}
