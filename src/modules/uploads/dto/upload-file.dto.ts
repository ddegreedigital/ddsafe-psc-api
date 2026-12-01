import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export enum UploadCategory {
  LOGO = 'LOGO',
  COMPLIANCE_DOC = 'COMPLIANCE_DOC',
  LICENCE = 'LICENCE',
  CERTIFICATE = 'CERTIFICATE',
  AUDIT_EVIDENCE = 'AUDIT_EVIDENCE',
  INCIDENT_EVIDENCE = 'INCIDENT_EVIDENCE',
  WELFARE = 'WELFARE',
  FIREARM = 'FIREARM',
  CANDIDATE_CV = 'CANDIDATE_CV',
  GENERAL = 'GENERAL',
}

export const ALLOWED_UPLOAD_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

export const MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export class UploadMetadataDto {
  @ApiPropertyOptional({
    enum: UploadCategory,
    default: UploadCategory.GENERAL,
  })
  @IsOptional()
  @IsEnum(UploadCategory)
  category?: UploadCategory = UploadCategory.GENERAL;
}

export class PresignUploadDto {
  @ApiProperty({ example: 'nscdc-licence-2026.pdf' })
  @IsString()
  @IsNotEmpty()
  filename: string;

  @ApiProperty({
    enum: ALLOWED_UPLOAD_MIME_TYPES,
    example: 'application/pdf',
  })
  @IsString()
  @IsNotEmpty()
  mimeType: string;

  @ApiPropertyOptional({
    enum: UploadCategory,
    default: UploadCategory.GENERAL,
  })
  @IsOptional()
  @IsEnum(UploadCategory)
  category?: UploadCategory = UploadCategory.GENERAL;

  @ApiPropertyOptional({ example: 245760 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_UPLOAD_SIZE_BYTES)
  sizeBytes?: number;
}
