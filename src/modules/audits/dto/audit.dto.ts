import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { ActionItemStatus, AuditOutcome } from '../interfaces/audit.interface';

export class CreateCorrectiveActionDto {
  @ApiProperty({ example: 'Repair chainlink gap near north perimeter boundary' })
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiProperty({ example: 'Estate Facility Manager / Supervisor Aliu' })
  @IsString()
  @IsNotEmpty()
  assignedToName: string;

  @ApiProperty({ example: '2026-11-10T18:00:00.000Z' })
  @IsDateString()
  deadline: string;
}

export class CreateSiteAuditDto {
  @ApiProperty({ example: 'estate-oderasafe' })
  @IsString()
  @IsNotEmpty()
  estateId: string;

  @ApiProperty({ example: 'site-oderasafe-main' })
  @IsString()
  @IsNotEmpty()
  siteId: string;

  @ApiProperty({ example: '2026-October' })
  @IsString()
  @IsNotEmpty()
  auditPeriod: string;

  @ApiProperty({ example: 98.5, minimum: 0, maximum: 100 })
  @IsNumber()
  @Min(0)
  @Max(100)
  attendanceScorePercent: number;

  @ApiProperty({ example: 95.0, minimum: 0, maximum: 100 })
  @IsNumber()
  @Min(0)
  @Max(100)
  patrolComplianceScorePercent: number;

  @ApiProperty({ example: 'Guards present on duty; minor physical gap discovered along North perimeter.' })
  @IsString()
  @IsNotEmpty()
  findings: string;

  @ApiPropertyOptional({
    example: ['https://cdn.ddsafe.ng/audits/fence-gap.jpg'],
    isArray: true,
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  evidencePhotoUrls?: string[];

  @ApiProperty({ type: [CreateCorrectiveActionDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateCorrectiveActionDto)
  correctiveActions: CreateCorrectiveActionDto[];

  @ApiProperty({ example: 'ACTION_REQUIRED', enum: ['COMPLIANT', 'ACTION_REQUIRED', 'NON_COMPLIANT'] })
  @IsString()
  @IsNotEmpty()
  outcome: AuditOutcome;
}

export class UpdateActionStatusDto {
  @ApiProperty({ enum: ['OPEN', 'IN_PROGRESS', 'RESOLVED'], example: 'RESOLVED' })
  @IsEnum(['OPEN', 'IN_PROGRESS', 'RESOLVED'])
  status: ActionItemStatus;

  @ApiPropertyOptional({ example: 'Fence gap welded and reinforced with barbed wire.' })
  @IsOptional()
  @IsString()
  resolutionNotes?: string;
}
