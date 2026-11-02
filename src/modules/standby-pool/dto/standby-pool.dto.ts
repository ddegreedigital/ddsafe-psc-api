import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class QueryStandbyPoolDto {
  @ApiPropertyOptional({ example: '2026-11-01T06:00:00.000Z', description: 'Desired coverage start time' })
  @IsOptional()
  @IsDateString()
  shiftStartTime?: string;

  @ApiPropertyOptional({ example: '2026-11-01T18:00:00.000Z', description: 'Desired coverage end time' })
  @IsOptional()
  @IsDateString()
  shiftEndTime?: string;
}

export class DispatchReplacementDto {
  @ApiProperty({ example: 'shift-001', description: 'ID of uncovered or no-show shift assignment' })
  @IsString()
  @IsNotEmpty()
  uncoveredAssignmentId: string;

  @ApiProperty({ example: 'guard-001', description: 'ID of standby guard selected as replacement' })
  @IsString()
  @IsNotEmpty()
  replacementGuardId: string;

  @ApiPropertyOptional({ example: 'Assigned as rapid replacement following no-show at North Gate' })
  @IsOptional()
  @IsString()
  replacementNotes?: string;
}
