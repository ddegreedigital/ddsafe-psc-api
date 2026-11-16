import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateShiftAssignmentDto {
  @ApiProperty({ example: 'estate-oderasafe' })
  @IsString()
  @IsNotEmpty()
  estateId: string;

  @ApiProperty({ example: 'site-oderasafe-main' })
  @IsString()
  @IsNotEmpty()
  siteId: string;

  @ApiProperty({ example: 'contract-oderasafe-001' })
  @IsString()
  @IsNotEmpty()
  contractId: string;

  @ApiProperty({ example: 'post-01', description: 'ID of the configured security post' })
  @IsString()
  @IsNotEmpty()
  postId: string;

  @ApiProperty({ example: 'Main Gate Access Post' })
  @IsString()
  @IsNotEmpty()
  postName: string;

  @ApiProperty({ example: 'guard-001', description: 'ID of eligible guard allocated from workforce pool' })
  @IsString()
  @IsNotEmpty()
  guardId: string;

  @ApiProperty({ example: '2026-11-01T06:00:00.000Z', description: 'Shift start timestamp' })
  @IsDateString()
  shiftStartTime: string;

  @ApiProperty({ example: '2026-11-01T18:00:00.000Z', description: 'Shift end timestamp (12hr shift)' })
  @IsDateString()
  shiftEndTime: string;

  @ApiPropertyOptional({ example: 'Armed access screening cover' })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class PublishRosterDto {
  @ApiProperty({ example: 'estate-oderasafe' })
  @IsString()
  @IsNotEmpty()
  estateId: string;

  @ApiProperty({ example: 'site-oderasafe-main' })
  @IsString()
  @IsNotEmpty()
  siteId: string;

  @ApiProperty({ example: '2026-11-01T00:00:00.000Z' })
  @IsDateString()
  startDate: string;

  @ApiProperty({ example: '2026-11-07T23:59:59.000Z' })
  @IsDateString()
  endDate: string;
}

export class QueryRosterDto {
  @ApiPropertyOptional({ example: 'estate-oderasafe' })
  @IsOptional()
  @IsString()
  estateId?: string;

  @ApiPropertyOptional({ example: 'guard-001' })
  @IsOptional()
  @IsString()
  guardId?: string;

  @ApiPropertyOptional({ example: '2026-11-01T00:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional({ example: '2026-11-07T23:59:59.000Z' })
  @IsOptional()
  @IsDateString()
  endDate?: string;
}

export class ShiftCheckInDto {
  @ApiPropertyOptional({ example: '2026-11-15T06:02:00.000Z' })
  @IsOptional()
  @IsDateString()
  checkInAt?: string;

  @ApiPropertyOptional({ example: 'Guard checked in at North Gate with full gear' })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class RecordPatrolScanDto {
  @ApiProperty({ example: 'cp-01' })
  @IsString()
  @IsNotEmpty()
  checkpointId: string;

  @ApiProperty({ example: 'QR-CP-01' })
  @IsString()
  @IsNotEmpty()
  qrOrNfcCode: string;

  @ApiPropertyOptional({ example: 'Water Reservoir Tower' })
  @IsOptional()
  @IsString()
  locationDescription?: string;

  @ApiPropertyOptional({ example: '2026-11-15T08:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  scannedAt?: string;
}

export class ShiftCheckOutDto {
  @ApiPropertyOptional({ example: '2026-11-15T18:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  checkOutAt?: string;

  @ApiPropertyOptional({ example: 'All gate logs and radio handed over to night shift relief' })
  @IsOptional()
  @IsString()
  handoverNotes?: string;
}

export class FlagNoShowDto {
  @ApiPropertyOptional({ example: 'Guard did not report within 30 minutes of shift start' })
  @IsOptional()
  @IsString()
  reason?: string;
}
