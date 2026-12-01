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
  Max,
  Min,
} from 'class-validator';

export enum InspectorFeedbackStatus {
  SUBMITTED = 'SUBMITTED',
  ACKNOWLEDGED = 'ACKNOWLEDGED',
  ACTIONED = 'ACTIONED',
  CLOSED = 'CLOSED',
}

export class CreateInspectorFeedbackDto {
  @ApiPropertyOptional({ example: 'Inspector Kunle Adewale' })
  @IsOptional()
  @IsString()
  inspectorName?: string;

  @ApiProperty({ example: 'estate-oderasafe' })
  @IsString()
  @IsNotEmpty()
  estateId: string;

  @ApiPropertyOptional({ example: 'site-oderasafe-main' })
  @IsOptional()
  @IsString()
  siteId?: string;

  @ApiPropertyOptional({ example: 'guard-001' })
  @IsOptional()
  @IsString()
  guardId?: string;

  @ApiProperty({ example: '2026-11-01T14:00:00Z' })
  @IsDateString()
  visitDate: string;

  @ApiProperty({ example: 5, minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  turnoutScore: number;

  @ApiProperty({ example: 4, minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  alertnessScore: number;

  @ApiProperty({ example: 5, minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  postComplianceScore: number;

  @ApiProperty({ example: 'Guard turnout crisp; gate logbook up to date.' })
  @IsString()
  @IsNotEmpty()
  observations: string;

  @ApiPropertyOptional({ example: 'Schedule refresher radio drill next week.' })
  @IsOptional()
  @IsString()
  recommendations?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  evidencePhotoUrls?: string[];

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  requiresFollowUp?: boolean = false;
}

export class UpdateInspectorFeedbackDto {
  @ApiPropertyOptional({ enum: InspectorFeedbackStatus })
  @IsOptional()
  @IsEnum(InspectorFeedbackStatus)
  status?: InspectorFeedbackStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  managementRemarks?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  requiresFollowUp?: boolean;
}
