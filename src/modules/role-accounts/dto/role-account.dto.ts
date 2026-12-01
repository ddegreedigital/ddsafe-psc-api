import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateRoleAccountDto {
  @ApiProperty({ example: 'Inspector Kunle Adewale' })
  @IsString()
  @IsNotEmpty()
  fullName: string;

  @ApiProperty({ example: 'inspector.kunle@secureforce.ng' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: '+2348035551234' })
  @IsString()
  @IsNotEmpty()
  phone: string;

  @ApiPropertyOptional({ example: 'Senior Field Inspector' })
  @IsOptional()
  @IsString()
  jobTitle?: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['site-oderasafe-main'],
    description: 'Assigned site IDs for inspectors',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  assignedSiteIds?: string[];

  @ApiPropertyOptional({ example: 'Field Operations' })
  @IsOptional()
  @IsString()
  department?: string;

  @ApiPropertyOptional({
    example: 'InspectorPass#2026',
    minLength: 12,
    maxLength: 128,
  })
  @IsOptional()
  @IsString()
  @MinLength(12)
  @MaxLength(128)
  password?: string;
}

export class UpdateRoleAccountDto {
  @ApiPropertyOptional({ example: 'Inspector Kunle Adewale' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  fullName?: string;

  @ApiPropertyOptional({ example: '+2348035551234' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  phone?: string;

  @ApiPropertyOptional({ example: 'Lead Field Inspector' })
  @IsOptional()
  @IsString()
  jobTitle?: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['site-oderasafe-main', 'site-emerald-01'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  assignedSiteIds?: string[];

  @ApiPropertyOptional({ example: 'Field Quality Assurance' })
  @IsOptional()
  @IsString()
  department?: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
