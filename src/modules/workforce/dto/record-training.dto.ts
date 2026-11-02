import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class RecordTrainingDto {
  @ApiProperty({ example: 'Basic Fire Safety & Evacuation Procedures' })
  @IsString()
  @IsNotEmpty()
  courseTitle: string;

  @ApiProperty({ example: 'Lagos State Safety Commission' })
  @IsString()
  @IsNotEmpty()
  institution: string;

  @ApiProperty({ example: '2025-06-10' })
  @IsDateString()
  certificationDate: string;

  @ApiPropertyOptional({ example: '2027-06-09' })
  @IsOptional()
  @IsDateString()
  expiryDate?: string;

  @ApiPropertyOptional({ example: 'https://cdn.ddsafe.ng/cert/fire-safety-99.pdf' })
  @IsOptional()
  @IsString()
  certificateUrl?: string;
}
