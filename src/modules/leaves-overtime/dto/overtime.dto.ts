import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { ApprovalStatus } from './leave.dto';

export class CreateOvertimeRequestDto {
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

  @ApiPropertyOptional({ example: 'shift-001' })
  @IsOptional()
  @IsString()
  rosterShiftId?: string;

  @ApiProperty({ example: '2026-11-05' })
  @IsDateString()
  workDate: string;

  @ApiProperty({ example: 4 })
  @IsNumber()
  @Min(0.5)
  @Max(24)
  hoursWorked: number;

  @ApiPropertyOptional({ example: 1.5, default: 1.5 })
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(3)
  rateMultiplier?: number = 1.5;

  @ApiPropertyOptional({
    example: 600,
    description:
      'Optional hourly base rate in NGN (defaults to guard monthly basicSalary / 176 if omitted)',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  hourlyBaseRate?: number;

  @ApiProperty({ example: 'Extended post cover due to relief delay' })
  @IsString()
  @IsNotEmpty()
  reason: string;
}

export class ReviewOvertimeDto {
  @ApiPropertyOptional({ example: 'Verified against gate logbook' })
  @IsOptional()
  @IsString()
  reviewNotes?: string;
}

export class QueryOvertimeDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  guardId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  estateId?: string;

  @ApiPropertyOptional({ enum: ApprovalStatus })
  @IsOptional()
  @IsEnum(ApprovalStatus)
  status?: ApprovalStatus;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  unpaidOnly?: boolean;

  @ApiPropertyOptional({ example: '2026-11' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}$/, { message: 'period must be YYYY-MM' })
  period?: string;
}
