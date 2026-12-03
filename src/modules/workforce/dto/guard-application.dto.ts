import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { EmploymentStatus, VettingStatus } from '../../../common/enums/status.enum';

export class QueryGuardApplicationsDto {
  @ApiPropertyOptional({
    enum: VettingStatus,
    default: VettingStatus.PENDING_VETTING,
    description: 'Filter guard applications by vetting status (defaults to PENDING_VETTING)',
  })
  @IsOptional()
  @IsEnum(VettingStatus)
  vettingStatus?: VettingStatus;

  @ApiPropertyOptional({ example: 'Babatunde', description: 'Search by name, phone, or employee reference' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ example: 20, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}

export class ApproveGuardApplicationDto {
  @ApiPropertyOptional({
    enum: EmploymentStatus,
    default: EmploymentStatus.ACTIVE,
    description: 'Employment status assigned upon approval (defaults to ACTIVE)',
  })
  @IsOptional()
  @IsEnum(EmploymentStatus)
  employmentStatus?: EmploymentStatus;

  @ApiPropertyOptional({ example: 'NIN, guarantor, and NSCDC licence verified' })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class RejectGuardApplicationDto {
  @ApiProperty({ example: 'Guarantor phone unreachable and NSCDC licence could not be verified' })
  @IsString()
  @IsNotEmpty()
  reason: string;
}
