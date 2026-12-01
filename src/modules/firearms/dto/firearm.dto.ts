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

export enum WeaponType {
  PUMP_ACTION = 'PUMP_ACTION',
  RIFLE = 'RIFLE',
  PISTOL = 'PISTOL',
  SHOTGUN = 'SHOTGUN',
  OTHER = 'OTHER',
}

export enum FirearmStatus {
  IN_ARMORY = 'IN_ARMORY',
  ISSUED = 'ISSUED',
  UNDER_MAINTENANCE = 'UNDER_MAINTENANCE',
  DECOMMISSIONED = 'DECOMMISSIONED',
  LOST_REPORTED = 'LOST_REPORTED',
}

export enum AmmunitionMovementType {
  RESTOCK = 'RESTOCK',
  ISSUE = 'ISSUE',
  RETURN = 'RETURN',
  EXPENDED = 'EXPENDED',
  AUDIT_ADJUSTMENT = 'AUDIT_ADJUSTMENT',
}

export enum FirearmCondition {
  SERVICEABLE = 'SERVICEABLE',
  NEEDS_CLEANING = 'NEEDS_CLEANING',
  DEFECTIVE = 'DEFECTIVE',
}

export class CreateFirearmDto {
  @ApiProperty({ example: 'SN-PUMP-2026-0091' })
  @IsString()
  @IsNotEmpty()
  serialNumber: string;

  @ApiProperty({ example: 'Mossberg' })
  @IsString()
  @IsNotEmpty()
  make: string;

  @ApiProperty({ example: '500 Tactical' })
  @IsString()
  @IsNotEmpty()
  model: string;

  @ApiProperty({ enum: WeaponType, example: WeaponType.PUMP_ACTION })
  @IsEnum(WeaponType)
  weaponType: WeaponType;

  @ApiProperty({ example: '12-Gauge' })
  @IsString()
  @IsNotEmpty()
  calibre: string;

  @ApiProperty({ example: 'NPF/ARM/2026/7712' })
  @IsString()
  @IsNotEmpty()
  permitNumber: string;

  @ApiPropertyOptional({ default: 'NPF / NSCDC' })
  @IsOptional()
  @IsString()
  issuingAuthority?: string = 'NPF / NSCDC';

  @ApiProperty({ example: '2028-12-31' })
  @IsDateString()
  permitExpiryDate: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  certificateUrl?: string;

  @ApiProperty({ example: 'Ikeja HQ Main Armory' })
  @IsString()
  @IsNotEmpty()
  armoryLocation: string;
}

export class UpdateFirearmDto {
  @ApiPropertyOptional({ enum: FirearmStatus })
  @IsOptional()
  @IsEnum(FirearmStatus)
  status?: FirearmStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  permitNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  permitExpiryDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  certificateUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  armoryLocation?: string;
}

export class IssueFirearmDto {
  @ApiProperty({ example: 'guard-001' })
  @IsString()
  @IsNotEmpty()
  guardId: string;

  @ApiProperty({ example: 'estate-oderasafe' })
  @IsString()
  @IsNotEmpty()
  estateId: string;

  @ApiPropertyOptional({ example: 'site-oderasafe-main' })
  @IsOptional()
  @IsString()
  siteId?: string;

  @ApiPropertyOptional({ example: 5, default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  roundsIssued?: number = 0;

  @ApiProperty({ example: 'Serviceable - inspected before night shift sign-out' })
  @IsString()
  @IsNotEmpty()
  conditionOnAction: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class ReturnFirearmDto {
  @ApiPropertyOptional({ example: 5, default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  roundsReturned?: number = 0;

  @ApiPropertyOptional({ example: 0, default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  roundsExpended?: number = 0;

  @ApiProperty({ example: 'Clean and serviceable on return' })
  @IsString()
  @IsNotEmpty()
  conditionOnAction: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class RecordAmmunitionMovementDto {
  @ApiProperty({ example: '12-Gauge' })
  @IsString()
  @IsNotEmpty()
  calibre: string;

  @ApiProperty({ example: 'Ikeja HQ Main Armory' })
  @IsString()
  @IsNotEmpty()
  armoryLocation: string;

  @ApiProperty({ enum: AmmunitionMovementType, example: AmmunitionMovementType.RESTOCK })
  @IsEnum(AmmunitionMovementType)
  movementType: AmmunitionMovementType;

  @ApiProperty({ example: 100 })
  @IsInt()
  quantity: number;

  @ApiPropertyOptional({ example: 50 })
  @IsOptional()
  @IsInt()
  @Min(0)
  reorderThreshold?: number;

  @ApiPropertyOptional({ example: 'LOT-2026-12G-A' })
  @IsOptional()
  @IsString()
  lotNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateFirearmInspectionDto {
  @ApiPropertyOptional({ example: 'fa-001' })
  @IsOptional()
  @IsString()
  firearmId?: string;

  @ApiPropertyOptional({ example: '2026-11-01T10:00:00Z' })
  @IsOptional()
  @IsDateString()
  inspectionDate?: string;

  @ApiProperty({ enum: FirearmCondition, example: FirearmCondition.SERVICEABLE })
  @IsEnum(FirearmCondition)
  condition: FirearmCondition;

  @ApiProperty({ example: true })
  @IsBoolean()
  serialVerified: boolean;

  @ApiProperty({ example: true })
  @IsBoolean()
  safetyMechanismPassed: boolean;

  @ApiProperty({ example: true })
  @IsBoolean()
  barrelClearPassed: boolean;

  @ApiProperty({ example: 'Bore clean, safety catch responsive, serial verified.' })
  @IsString()
  @IsNotEmpty()
  findings: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  evidencePhotoUrls?: string[];

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @IsDateString()
  nextInspectionDue?: string;
}
