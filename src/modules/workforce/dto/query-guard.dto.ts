import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { EmploymentStatus, VettingStatus } from '../../../common/enums/status.enum';

export class QueryGuardDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Filter by search query (name, phone, employee ref)' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ enum: EmploymentStatus })
  @IsOptional()
  @IsEnum(EmploymentStatus)
  employmentStatus?: EmploymentStatus;

  @ApiPropertyOptional({ enum: VettingStatus })
  @IsOptional()
  @IsEnum(VettingStatus)
  vettingStatus?: VettingStatus;

  @ApiPropertyOptional({ description: 'Filter by deployment eligibility (true/false)' })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  isEligibleForDeployment?: boolean;
}
