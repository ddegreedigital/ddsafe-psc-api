import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class TogglePatrolGpsDto {
  @ApiProperty({ example: 'estate-oderasafe' })
  @IsString()
  @IsNotEmpty()
  estateId: string;

  @ApiProperty({ example: true, description: 'Enable or disable live patrol GPS tracking for this estate' })
  @IsBoolean()
  gpsTrackingEnabled: boolean;

  @ApiPropertyOptional({ example: 100, minimum: 10, maximum: 5000 })
  @IsOptional()
  @IsNumber()
  @Min(10)
  @Max(5000)
  geofenceRadiusMeters?: number;

  @ApiPropertyOptional({ example: 30, minimum: 10, maximum: 600 })
  @IsOptional()
  @IsNumber()
  @Min(10)
  @Max(600)
  pingIntervalSeconds?: number;

  @ApiPropertyOptional({ example: 'Enabled per Estate Admin patrol SLA requirement' })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class RecordGuardPositionDto {
  @ApiProperty({ example: 'estate-oderasafe' })
  @IsString()
  @IsNotEmpty()
  estateId: string;

  @ApiProperty({ example: 'guard-001' })
  @IsString()
  @IsNotEmpty()
  guardId: string;

  @ApiProperty({ example: 6.5244, minimum: -90, maximum: 90 })
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude: number;

  @ApiProperty({ example: 3.3792, minimum: -180, maximum: 180 })
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude: number;

  @ApiPropertyOptional({ example: 1.4, description: 'Speed in m/s' })
  @IsOptional()
  @IsNumber()
  speed?: number;

  @ApiPropertyOptional({ example: 180, description: 'Bearing in degrees' })
  @IsOptional()
  @IsNumber()
  heading?: number;

  @ApiPropertyOptional({ example: 88, description: 'Device battery percentage (0-100)' })
  @IsOptional()
  @IsNumber()
  batteryLevel?: number;

  @ApiPropertyOptional({ example: '2026-11-15T10:15:00.000Z' })
  @IsOptional()
  @IsDateString()
  recordedAt?: string;
}
