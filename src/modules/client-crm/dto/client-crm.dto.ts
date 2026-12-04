import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export enum ClientType {
  RESIDENTIAL_ESTATE = 'RESIDENTIAL_ESTATE',
  CORPORATE = 'CORPORATE',
  INDUSTRIAL = 'INDUSTRIAL',
  RETAIL = 'RETAIL',
  GOVERNMENT = 'GOVERNMENT',
  HOSPITALITY = 'HOSPITALITY',
}

export enum ClientStatus {
  PROSPECT = 'PROSPECT',
  ONBOARDING = 'ONBOARDING',
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
  CHURNED = 'CHURNED',
}

export enum ClientEstateOnboardingStatus {
  PROSPECT = 'PROSPECT',
  CONTRACT_DRAFT = 'CONTRACT_DRAFT',
  AWAITING_HUB_GRANT = 'AWAITING_HUB_GRANT',
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
}

export enum CommChannel {
  EMAIL = 'EMAIL',
  PHONE = 'PHONE',
  MEETING = 'MEETING',
  WHATSAPP = 'WHATSAPP',
  SITE_VISIT = 'SITE_VISIT',
  ESCALATION = 'ESCALATION',
}

export enum CommDirection {
  INBOUND = 'INBOUND',
  OUTBOUND = 'OUTBOUND',
}

export class CreateClientOrgDto {
  @ApiProperty({ example: 'OderaSafe Residents Association' })
  @IsString()
  @IsNotEmpty()
  organizationName: string;

  @ApiPropertyOptional({ example: 'OderaSafe Estate' })
  @IsOptional()
  @IsString()
  tradingName?: string;

  @ApiProperty({ enum: ClientType, example: ClientType.RESIDENTIAL_ESTATE })
  @IsEnum(ClientType)
  clientType: ClientType;

  @ApiPropertyOptional({ example: 'CAC-IT-992104' })
  @IsOptional()
  @IsString()
  rcOrTinNumber?: string;

  @ApiProperty({ example: 'Chief Emeka Nwosu' })
  @IsString()
  @IsNotEmpty()
  primaryContactName: string;

  @ApiProperty({ example: 'estate.admin@oderasafe.com' })
  @IsEmail()
  primaryContactEmail: string;

  @ApiProperty({ example: '+2348091112233' })
  @IsString()
  @IsNotEmpty()
  primaryContactPhone: string;

  @ApiProperty({ example: 'Plot 12, Lekki Phase 1, Lagos' })
  @IsString()
  @IsNotEmpty()
  billingAddress: string;

  @ApiProperty({ example: 'Lekki' })
  @IsString()
  @IsNotEmpty()
  city: string;

  @ApiProperty({ example: 'Lagos' })
  @IsString()
  @IsNotEmpty()
  state: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  logoUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  accountManagerUserId?: string;

  @ApiPropertyOptional({ enum: ClientStatus, default: ClientStatus.ACTIVE })
  @IsOptional()
  @IsEnum(ClientStatus)
  status?: ClientStatus = ClientStatus.ACTIVE;
}

export class UpdateClientOrgDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  organizationName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  tradingName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  primaryContactName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  primaryContactEmail?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  primaryContactPhone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  billingAddress?: string;

  @ApiPropertyOptional({ enum: ClientStatus })
  @IsOptional()
  @IsEnum(ClientStatus)
  status?: ClientStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  accountManagerUserId?: string;
}

export class CreateClientEstateDto {
  @ApiPropertyOptional({ example: 'client-001' })
  @IsOptional()
  @IsString()
  clientId?: string;

  @ApiPropertyOptional({ example: 'estate-oderasafe' })
  @IsOptional()
  @IsString()
  hubEstateId?: string;

  @ApiProperty({ example: 'Lekki Gardens Phase IV' })
  @IsString()
  @IsNotEmpty()
  branchOrEstateName: string;

  @ApiProperty({ example: 'EST-LGP4-01' })
  @IsString()
  @IsNotEmpty()
  branchCode: string;

  @ApiProperty({ example: 'Km 22 Lekki-Epe Expressway, Lagos' })
  @IsString()
  @IsNotEmpty()
  address: string;

  @ApiProperty({ example: 'Ajah' })
  @IsString()
  @IsNotEmpty()
  city: string;

  @ApiProperty({ example: 'Lagos' })
  @IsString()
  @IsNotEmpty()
  state: string;

  @ApiPropertyOptional({ example: 250, default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  totalUnitsOrHouses?: number = 0;

  @ApiProperty({ example: 'Mrs Ronke Adeyemi' })
  @IsString()
  @IsNotEmpty()
  contactName: string;

  @ApiProperty({ example: 'ronke@lekkigardens4.ng' })
  @IsEmail()
  contactEmail: string;

  @ApiProperty({ example: '+2348082223344' })
  @IsString()
  @IsNotEmpty()
  contactPhone: string;

  @ApiPropertyOptional({
    enum: ClientEstateOnboardingStatus,
    default: ClientEstateOnboardingStatus.PROSPECT,
  })
  @IsOptional()
  @IsEnum(ClientEstateOnboardingStatus)
  onboardingStatus?: ClientEstateOnboardingStatus =
    ClientEstateOnboardingStatus.PROSPECT;
}

export class UpdateClientEstateDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  hubEstateId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  branchOrEstateName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  totalUnitsOrHouses?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  contactName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  contactEmail?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  contactPhone?: string;

  @ApiPropertyOptional({ enum: ClientEstateOnboardingStatus })
  @IsOptional()
  @IsEnum(ClientEstateOnboardingStatus)
  onboardingStatus?: ClientEstateOnboardingStatus;
}

export class CreateClientCommDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  clientId?: string;

  @ApiPropertyOptional({ example: 'estate-oderasafe' })
  @IsOptional()
  @IsString()
  estateId?: string;

  @ApiProperty({ enum: CommChannel, example: CommChannel.MEETING })
  @IsEnum(CommChannel)
  channel: CommChannel;

  @ApiProperty({ enum: CommDirection, example: CommDirection.OUTBOUND })
  @IsEnum(CommDirection)
  direction: CommDirection;

  @ApiProperty({ example: 'Monthly QBR Security Review' })
  @IsString()
  @IsNotEmpty()
  subject: string;

  @ApiProperty({ example: 'Reviewed November patrol SLA compliance and night gate staffing.' })
  @IsString()
  @IsNotEmpty()
  summary: string;

  @ApiProperty({ example: 'Chief Emeka Nwosu' })
  @IsString()
  @IsNotEmpty()
  contactPersonName: string;

  @ApiPropertyOptional({ example: '2026-11-15' })
  @IsOptional()
  @IsDateString()
  followUpDate?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  attachmentUrls?: string[];
}

export class UpdateClientCommDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  followUpCompleted?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  summary?: string;
}

export class CreateClientRatingDto {
  @ApiPropertyOptional({ example: 'psc-secureforce-001' })
  @IsOptional()
  @IsString()
  pscId?: string;

  @ApiProperty({ example: 'estate-oderasafe' })
  @IsString()
  @IsNotEmpty()
  estateId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  clientId?: string;

  @ApiPropertyOptional({ example: 'contract-oderasafe-001' })
  @IsOptional()
  @IsString()
  contractId?: string;

  @ApiPropertyOptional({ example: '2026-10' })
  @IsOptional()
  @IsString()
  period?: string;

  @ApiProperty({ example: 5, minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  overallStars: number;

  @ApiPropertyOptional({ example: 5, minimum: 1, maximum: 5 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  guardConductStars?: number;

  @ApiPropertyOptional({ example: 5, minimum: 1, maximum: 5 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  punctualityStars?: number;

  @ApiPropertyOptional({ example: 4, minimum: 1, maximum: 5 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  incidentResponseStars?: number;

  @ApiPropertyOptional({ example: 5, minimum: 1, maximum: 5 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  supervisionStars?: number;

  @ApiPropertyOptional({ example: 'Excellent response during night perimeter drill.' })
  @IsOptional()
  @IsString()
  comment?: string;
}

export class RespondClientRatingDto {
  @ApiProperty({ example: 'Thank you for your feedback. We appreciate the partnership.' })
  @IsString()
  @IsNotEmpty()
  pscResponse: string;
}

export class CreateClientLoginDto {
  @ApiPropertyOptional({
    example: 'estate-oderasafe',
    description:
      'Estate ID to bind to the ESTATE_ADMIN account. If omitted, resolves from the first estate linked to this client organization.',
  })
  @IsOptional()
  @IsString()
  estateId?: string;

  @ApiPropertyOptional({
    example: 'estate.admin@oderasafe.com',
    description: 'Defaults to the client organization primaryContactEmail',
  })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({
    example: 'Chief Emeka Nwosu',
    description: 'Defaults to the client organization primaryContactName',
  })
  @IsOptional()
  @IsString()
  fullName?: string;

  @ApiPropertyOptional({
    example: '+2348091112233',
    description: 'Defaults to the client organization primaryContactPhone',
  })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({
    example: 'Estate Administrator',
    description: 'Defaults to "Estate Administrator"',
  })
  @IsOptional()
  @IsString()
  jobTitle?: string;

  @ApiPropertyOptional({
    example: 'TempPass#2026!',
    minLength: 12,
    maxLength: 128,
    description:
      'Optional initial password for local staging fallback before Identity Service credentials are live',
  })
  @IsOptional()
  @IsString()
  @MinLength(12)
  @MaxLength(128)
  password?: string;
}
