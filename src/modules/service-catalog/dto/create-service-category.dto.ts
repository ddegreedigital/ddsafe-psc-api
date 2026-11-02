import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsNotEmpty, IsNumber, IsOptional, IsPositive, IsString } from 'class-validator';
import { BillingUnit } from '../../../common/enums/status.enum';

export class CreateServiceCategoryDto {
  @ApiProperty({ example: 'Static 24/7 Gate Security', description: 'Name of the service tier' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'SRV-STATIC-247', description: 'Internal service identifier/code' })
  @IsString()
  @IsNotEmpty()
  code: string;

  @ApiPropertyOptional({ example: 'Armed or unarmed perimeter and access control guard stationed 24/7' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ enum: BillingUnit, example: BillingUnit.PER_GUARD_PER_MONTH })
  @IsEnum(BillingUnit)
  billingUnit: BillingUnit;

  @ApiProperty({ example: 120000, description: 'Price per billing unit in specified currency' })
  @IsNumber()
  @IsPositive()
  unitPrice: number;

  @ApiPropertyOptional({ example: 'NGN', default: 'NGN' })
  @IsOptional()
  @IsString()
  currency?: string = 'NGN';
}

export class UpdateServiceCategoryDto {
  @ApiPropertyOptional({ example: 'Static 24/7 Perimeter & Gate Security' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ example: 'Updated service description' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ enum: BillingUnit })
  @IsOptional()
  @IsEnum(BillingUnit)
  billingUnit?: BillingUnit;

  @ApiPropertyOptional({ example: 135000 })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  unitPrice?: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
