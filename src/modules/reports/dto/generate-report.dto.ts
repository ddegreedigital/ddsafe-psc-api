import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class GenerateReportDto {
  @ApiProperty({ example: 'estate-oderasafe', description: 'Client Estate identifier (strictly isolated)' })
  @IsString()
  @IsNotEmpty()
  estateId: string;

  @ApiProperty({ example: 'October 2026' })
  @IsString()
  @IsNotEmpty()
  reportingPeriod: string;

  @ApiProperty({ example: '2026-10-01T00:00:00.000Z' })
  @IsDateString()
  startDate: string;

  @ApiProperty({ example: '2026-10-31T23:59:59.000Z' })
  @IsDateString()
  endDate: string;

  @ApiPropertyOptional({
    example: 'Security deployment exceeded agreed SLAs across perimeter access and patrol compliance.',
  })
  @IsOptional()
  @IsString()
  executiveSummary?: string;
}
