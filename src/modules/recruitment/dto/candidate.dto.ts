import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export enum CandidateStage {
  APPLIED = 'APPLIED',
  SCREENING = 'SCREENING',
  PHYSICAL_APTITUDE = 'PHYSICAL_APTITUDE',
  INTERVIEW = 'INTERVIEW',
  VETTING_NIN = 'VETTING_NIN',
  GUARANTOR_CHECK = 'GUARANTOR_CHECK',
  MEDICAL_CLEARANCE = 'MEDICAL_CLEARANCE',
  OFFERED = 'OFFERED',
  HIRED = 'HIRED',
  REJECTED = 'REJECTED',
  WITHDRAWN = 'WITHDRAWN',
}

export class CandidateGuarantorDto {
  @ApiProperty({ example: 'Chief Ibrahim Musa' })
  @IsString()
  @IsNotEmpty()
  fullName: string;

  @ApiProperty({ example: '+2348034445566' })
  @IsString()
  @IsNotEmpty()
  phone: string;

  @ApiPropertyOptional({ example: 'ibrahim.musa@example.com' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiProperty({ example: '15 Admiralty Way, Lekki, Lagos' })
  @IsString()
  @IsNotEmpty()
  address: string;

  @ApiProperty({ example: 'Uncle' })
  @IsString()
  @IsNotEmpty()
  relationship: string;
}

export class CreateCandidateDto {
  @ApiProperty({ example: 'Tunde' })
  @IsString()
  @IsNotEmpty()
  firstName: string;

  @ApiProperty({ example: 'Bakare' })
  @IsString()
  @IsNotEmpty()
  lastName: string;

  @ApiPropertyOptional({ example: 'tunde.bakare@example.com' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiProperty({ example: '+2348051112233' })
  @IsString()
  @IsNotEmpty()
  phone: string;

  @ApiProperty({ example: '18 Allen Avenue, Ikeja, Lagos' })
  @IsString()
  @IsNotEmpty()
  address: string;

  @ApiPropertyOptional({ example: '1994-05-12' })
  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  @ApiPropertyOptional({ example: 'MALE' })
  @IsOptional()
  @IsString()
  gender?: string;

  @ApiPropertyOptional({ example: 'Ogun' })
  @IsOptional()
  @IsString()
  stateOfOrigin?: string;

  @ApiPropertyOptional({ example: '12345678901' })
  @IsOptional()
  @IsString()
  ninNumber?: string;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  ninVerified?: boolean;

  @ApiProperty({ example: 'Armed Guard / Gate Patrol Officer' })
  @IsString()
  @IsNotEmpty()
  appliedPosition: string;

  @ApiPropertyOptional({ example: 'Referral' })
  @IsOptional()
  @IsString()
  source?: string;

  @ApiPropertyOptional({ example: '/api/v1/uploads/files/cv-tunde.pdf' })
  @IsOptional()
  @IsString()
  cvDocumentUrl?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  certificateUrls?: string[];

  @ApiPropertyOptional({ type: CandidateGuarantorDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => CandidateGuarantorDto)
  guarantorDetails?: CandidateGuarantorDto;
}

export class UpdateCandidateDto {
  @ApiPropertyOptional({ example: 'Tunde' })
  @IsOptional()
  @IsString()
  firstName?: string;

  @ApiPropertyOptional({ example: 'Bakare' })
  @IsOptional()
  @IsString()
  lastName?: string;

  @ApiPropertyOptional({ example: 'tunde.bakare@example.com' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ example: '+2348051112233' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ example: '18 Allen Avenue, Ikeja, Lagos' })
  @IsOptional()
  @IsString()
  address?: string;

  @ApiPropertyOptional({ example: '12345678901' })
  @IsOptional()
  @IsString()
  ninNumber?: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  ninVerified?: boolean;

  @ApiPropertyOptional({ example: 84.5 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  interviewScore?: number;

  @ApiPropertyOptional({ example: 'FIT' })
  @IsOptional()
  @IsString()
  medicalFitStatus?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  cvDocumentUrl?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  certificateUrls?: string[];

  @ApiPropertyOptional({ type: CandidateGuarantorDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => CandidateGuarantorDto)
  guarantorDetails?: CandidateGuarantorDto;
}

export class MoveCandidateStageDto {
  @ApiProperty({ enum: CandidateStage, example: CandidateStage.VETTING_NIN })
  @IsEnum(CandidateStage)
  toStage: CandidateStage;

  @ApiPropertyOptional({ example: 'Passed physical aptitude and interview panel' })
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional({ example: 'Failed guarantor verification' })
  @IsOptional()
  @IsString()
  rejectionReason?: string;
}

export class HireCandidateDto {
  @ApiProperty({ example: 'EMP-SF-0101' })
  @IsString()
  @IsNotEmpty()
  employeeReferenceNumber: string;

  @ApiProperty({ example: 'NSCDC/GRD/2026/90123' })
  @IsString()
  @IsNotEmpty()
  licenceNumber: string;

  @ApiPropertyOptional({ example: 'Nigeria Security and Civil Defence Corps (NSCDC)' })
  @IsOptional()
  @IsString()
  issuingAuthority?: string;

  @ApiProperty({ example: '2026-01-10' })
  @IsDateString()
  licenceIssueDate: string;

  @ApiProperty({ example: '2028-01-09' })
  @IsDateString()
  licenceExpiryDate: string;

  @ApiPropertyOptional({ example: 90000 })
  @IsOptional()
  @IsNumber()
  basicSalary?: number;

  @ApiPropertyOptional({ example: 15000 })
  @IsOptional()
  @IsNumber()
  housingAllowance?: number;

  @ApiPropertyOptional({ example: 10000 })
  @IsOptional()
  @IsNumber()
  transportAllowance?: number;

  @ApiPropertyOptional({ example: 'Access Bank' })
  @IsOptional()
  @IsString()
  bankName?: string;

  @ApiPropertyOptional({ example: '044' })
  @IsOptional()
  @IsString()
  bankCode?: string;

  @ApiPropertyOptional({ example: '0123456789' })
  @IsOptional()
  @IsString()
  accountNumber?: string;
}

export class QueryCandidateDto {
  @ApiPropertyOptional({ enum: CandidateStage })
  @IsOptional()
  @IsEnum(CandidateStage)
  stage?: CandidateStage;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  ninVerified?: boolean;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}
