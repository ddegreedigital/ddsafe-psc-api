import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { GrantScope } from '../../../common/enums/scope.enum';

export class CreateEstateAccessRequestDto {
  @ApiProperty({ example: 'estate-oderasafe' })
  @IsString()
  @IsNotEmpty()
  estateId: string;

  @ApiPropertyOptional({ example: 'contract-oderasafe-001' })
  @IsOptional()
  @IsString()
  contractId?: string;

  @ApiProperty({
    enum: GrantScope,
    isArray: true,
    example: [GrantScope.SOS_LOCATION, GrantScope.INCIDENTS],
  })
  @IsArray()
  @ArrayNotEmpty()
  @IsEnum(GrantScope, { each: true })
  requestedScopes: GrantScope[];

  @ApiPropertyOptional({
    example:
      'Requesting SOS backup and location visibility for rapid emergency response.',
  })
  @IsOptional()
  @IsString()
  note?: string;
}

export class SyncSiteDetailsDto {
  @ApiProperty({ example: 'site-oderasafe-main' })
  @IsString()
  @IsNotEmpty()
  siteId: string;
}

export class AcknowledgeSosBackupDto {
  @ApiPropertyOptional({
    example: 'Supreme Guard console acknowledged SOS. Verifying nearest patrol.',
  })
  @IsOptional()
  @IsString()
  note?: string;
}

export class DispatchSosBackupDto {
  @ApiPropertyOptional({
    example: 'Dispatched rapid response patrol van (ETA 4 minutes).',
  })
  @IsOptional()
  @IsString()
  note?: string;

  @ApiPropertyOptional({
    example: 'guard-001',
    description:
      'Optional eligible PSC guard ID to link with local PSC dispatch records',
  })
  @IsOptional()
  @IsString()
  backupGuardId?: string;
}

export class RouteSosLocationDto {
  @ApiPropertyOptional({ example: 'North Gate' })
  @IsOptional()
  @IsString()
  zone?: string;

  @ApiPropertyOptional({ example: 'North Gate Perimeter Beat' })
  @IsOptional()
  @IsString()
  locationDescription?: string;

  @ApiPropertyOptional({ example: 6.5244 })
  @IsOptional()
  @IsNumber()
  latitude?: number;

  @ApiPropertyOptional({ example: 3.3792 })
  @IsOptional()
  @IsNumber()
  longitude?: number;
}

export class RouteSosRelatedIncidentDto {
  @ApiProperty({ example: 'inc-sos-estate-002' })
  @IsString()
  @IsNotEmpty()
  id: string;

  @ApiProperty({ example: 'Perimeter intrusion alarm at North Gate' })
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiPropertyOptional({
    example: 'Guard pressed distress button during gate confrontation.',
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ example: 'CRITICAL' })
  @IsString()
  @IsNotEmpty()
  severity: string;

  @ApiProperty({ example: 'ACTIVE' })
  @IsString()
  @IsNotEmpty()
  status: string;
}

export class RouteSosBackupRequestDto {
  @ApiProperty({ example: 'inc-sos-estate-002' })
  @IsString()
  @IsNotEmpty()
  incidentId: string;

  @ApiPropertyOptional({ example: 'sos-estate-002' })
  @IsOptional()
  @IsString()
  sosId?: string;

  @ApiProperty({ example: 'psc-secureforce-001' })
  @IsString()
  @IsNotEmpty()
  pscId: string;

  @ApiProperty({ example: 'estate-oderasafe' })
  @IsString()
  @IsNotEmpty()
  estateId: string;

  @ApiPropertyOptional({ example: 'OderaSafe Estate' })
  @IsOptional()
  @IsString()
  estateName?: string;

  @ApiProperty({ example: 'guard-001' })
  @IsString()
  @IsNotEmpty()
  guardId: string;

  @ApiPropertyOptional({ example: 'Emeka Okafor' })
  @IsOptional()
  @IsString()
  guardName?: string;

  @ApiPropertyOptional({ example: 'SECURITY_THREAT' })
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional({ enum: ['IMMEDIATE', 'LATER'], example: 'IMMEDIATE' })
  @IsOptional()
  @IsIn(['IMMEDIATE', 'LATER'])
  requestType?: 'IMMEDIATE' | 'LATER';

  @ApiPropertyOptional({
    example: true,
    description:
      'Whether SOS is active on the estate subscription. Defaults to true if omitted.',
  })
  @IsOptional()
  @IsBoolean()
  estateSosSubscriptionActive?: boolean;

  @ApiPropertyOptional({ type: RouteSosLocationDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => RouteSosLocationDto)
  location?: RouteSosLocationDto;

  @ApiPropertyOptional({ type: RouteSosRelatedIncidentDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => RouteSosRelatedIncidentDto)
  relatedIncident?: RouteSosRelatedIncidentDto;
}
