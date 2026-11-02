import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';

export class RecordScorecardDto {
  @ApiProperty({ example: '2026-Q3' })
  @IsString()
  @IsNotEmpty()
  reviewPeriod: string;

  @ApiProperty({ example: 4.8, minimum: 1, maximum: 5 })
  @IsNumber()
  @Min(1)
  @Max(5)
  rating: number;

  @ApiProperty({ example: 98.5, minimum: 0, maximum: 100, description: 'Shift attendance compliance %' })
  @IsNumber()
  @Min(0)
  @Max(100)
  attendanceScorePercent: number;

  @ApiProperty({ example: 95.0, minimum: 0, maximum: 100, description: 'Incident response SLA compliance %' })
  @IsNumber()
  @Min(0)
  @Max(100)
  incidentHandlingScorePercent: number;

  @ApiPropertyOptional({ example: 'Exemplary conduct during North Gate perimeter incident.' })
  @IsOptional()
  @IsString()
  comments?: string;

  @ApiProperty({ example: 'Captain Aliu (Operations Supervisor)' })
  @IsString()
  @IsNotEmpty()
  reviewerName: string;
}
