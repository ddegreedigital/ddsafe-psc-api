import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { IncidentSeverity } from '../interfaces/incident.interface';

export class ReportIncidentDto {
  @ApiProperty({ example: 'estate-oderasafe' })
  @IsString()
  @IsNotEmpty()
  estateId: string;

  @ApiPropertyOptional({ example: 'site-oderasafe-main' })
  @IsOptional()
  @IsString()
  siteId?: string;

  @ApiProperty({ example: 'Suspicious intruder along North Perimeter fence' })
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiProperty({ example: 'Unidentified male attempted climbing chainlink fence near Water Tower.' })
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiProperty({ example: 'HIGH', enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] })
  @IsString()
  @IsNotEmpty()
  severity: IncidentSeverity;

  @ApiProperty({ example: 'North Perimeter, Sector 3 between CP-01 and CP-02' })
  @IsString()
  @IsNotEmpty()
  locationDescription: string;

  @ApiPropertyOptional({ example: { latitude: 6.5244, longitude: 3.3792 } })
  @IsOptional()
  gpsCoordinates?: { latitude: number; longitude: number };

  @ApiPropertyOptional({
    example: ['https://cdn.ddsafe.ng/incidents/inc-photo-1.jpg'],
    isArray: true,
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  evidencePhotos?: string[];

  @ApiPropertyOptional({ example: 'guard-001' })
  @IsOptional()
  @IsString()
  reportedByGuardId?: string;
}

export class TriggerSosDto {
  @ApiProperty({ example: 'estate-oderasafe' })
  @IsString()
  @IsNotEmpty()
  estateId: string;

  @ApiProperty({ example: 'guard-001', description: 'ID of the guard in active distress' })
  @IsString()
  @IsNotEmpty()
  guardId: string;

  @ApiProperty({ example: 'Water Tower Compound North Perimeter' })
  @IsString()
  @IsNotEmpty()
  locationDescription: string;

  @ApiPropertyOptional({ example: { latitude: 6.5244, longitude: 3.3792 } })
  @IsOptional()
  gpsCoordinates?: { latitude: number; longitude: number };

  @ApiPropertyOptional({ example: 'Under physical confrontation by trespassers' })
  @IsOptional()
  @IsString()
  distressNotes?: string;
}

export class DispatchBackupGuardDto {
  @ApiProperty({ example: 'guard-001', description: 'ID of replacement/backup guard deployed' })
  @IsString()
  @IsNotEmpty()
  backupGuardId: string;

  @ApiPropertyOptional({ example: 'Motorized patrol unit dispatched with non-lethal equipment' })
  @IsOptional()
  @IsString()
  dispatchNotes?: string;
}

export class ResolveIncidentDto {
  @ApiProperty({ example: 'Intruder apprehended by backup unit and handed over to local police' })
  @IsString()
  @IsNotEmpty()
  resolutionNotes: string;
}
