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
