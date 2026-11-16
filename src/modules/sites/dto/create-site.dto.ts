import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  ValidateNested,
} from 'class-validator';

export class SecurityPostDto {
  @ApiProperty({ example: 'Main Gate Access & Visitor Screening' })
  @IsString()
  @IsNotEmpty()
  postName: string;

  @ApiProperty({ example: 'North entrance near Boulevard intersection' })
  @IsString()
  @IsNotEmpty()
  locationDescription: string;

  @ApiProperty({ example: 2, description: 'Guards required concurrently at this post per shift' })
  @IsNumber()
  @IsPositive()
  requiredGuardsPerShift: number;

  @ApiProperty({ example: ['DAY_12HR', 'NIGHT_12HR'], isArray: true })
  @IsArray()
  @IsString({ each: true })
  shiftPatterns: string[];
}

export class PatrolCheckpointDto {
  @ApiProperty({ example: 'CP-01 - Water Reservoir Tower' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'QR-RES-001', description: 'NFC tag or QR payload scanned by guard' })
  @IsString()
  @IsNotEmpty()
  qrOrNfcCode: string;

  @ApiProperty({ example: 'Mounted on utility post adjacent to reservoir tank' })
  @IsString()
  @IsNotEmpty()
  locationDescription: string;

  @ApiPropertyOptional({ example: { latitude: 6.5244, longitude: 3.3792 } })
  @IsOptional()
  gpsCoordinates?: { latitude: number; longitude: number };
}

export class PatrolRequirementDto {
  @ApiProperty({ example: 2, description: 'Patrol cycle frequency in hours (e.g. every 2 hours)' })
  @IsNumber()
  @IsPositive()
  frequencyHours: number;

  @ApiProperty({ type: [PatrolCheckpointDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PatrolCheckpointDto)
  mandatoryCheckpoints: PatrolCheckpointDto[];

  @ApiPropertyOptional({ example: 'Guards must scan each checkpoint in sequential order' })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class IncidentEscalationDto {
  @ApiProperty({ example: 'Chief Security Officer Aliu' })
  @IsString()
  @IsNotEmpty()
  primaryContactName: string;

  @ApiProperty({ example: '+2348031112222' })
  @IsString()
  @IsNotEmpty()
  primaryContactPhone: string;

  @ApiProperty({ example: true, description: 'Auto-broadcast incident & SOS alerts to Estate Admin' })
  @IsBoolean()
  notifyEstateAdminImmediately: boolean;

  @ApiPropertyOptional({ example: 'For Level 3 incidents, contact local DPO at Area F police station' })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class EstateSubscriptionCapabilitiesDto {
  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  patrol?: boolean;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  incidents?: boolean;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  sos?: boolean;
}

export class CreateSiteDto {
  @ApiProperty({ example: 'estate-oderasafe' })
  @IsString()
  @IsNotEmpty()
  estateId: string;

  @ApiProperty({ example: 'contract-oderasafe-001' })
  @IsString()
  @IsNotEmpty()
  contractId: string;

  @ApiProperty({ example: 'OderaSafe Estate Main Campus' })
  @IsString()
  @IsNotEmpty()
  siteName: string;

  @ApiProperty({ example: '1 Odera Close, Off Lekki-Epe Expressway, Lagos' })
  @IsString()
  @IsNotEmpty()
  address: string;

  @ApiProperty({ type: [SecurityPostDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SecurityPostDto)
  securityPosts: SecurityPostDto[];

  @ApiProperty({ type: PatrolRequirementDto })
  @ValidateNested()
  @Type(() => PatrolRequirementDto)
  patrolRequirements: PatrolRequirementDto;

  @ApiProperty({ type: IncidentEscalationDto })
  @ValidateNested()
  @Type(() => IncidentEscalationDto)
  incidentEscalation: IncidentEscalationDto;

  @ApiPropertyOptional({ type: EstateSubscriptionCapabilitiesDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => EstateSubscriptionCapabilitiesDto)
  estateSubscriptionCapabilities?: EstateSubscriptionCapabilitiesDto;
}
