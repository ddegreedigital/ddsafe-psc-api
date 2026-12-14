import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { UserRole } from '../../../common/enums/role.enum';

export const ALLOWED_PSC_USER_ROLES = [
  UserRole.PSC_SUPER_ADMIN,
  UserRole.SUPREME_GUARD,
  UserRole.PSC_ADMIN,
  UserRole.PSC_BILLING_ADMIN,
  UserRole.INSPECTOR,
  UserRole.HR_MANAGER,
  UserRole.FINANCE_MANAGER,
  UserRole.ESTATE_ADMIN,
  UserRole.GUARD,
] as const;

export type AllowedPscUserRole = (typeof ALLOWED_PSC_USER_ROLES)[number];

export class LoginDto {
  @ApiProperty({ example: 'admin@secureforce.ng' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'SecureP@ssw0rd2026', minLength: 8 })
  @IsString()
  @IsNotEmpty()
  password: string;
}

export class RefreshTokenDto {
  @ApiProperty({ example: 'rt_9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c' })
  @IsString()
  @IsNotEmpty()
  @MinLength(20)
  refreshToken: string;
}

export class VerifyEmailDto {
  @ApiProperty({ example: 'admin@secureforce.ng' })
  @IsEmail()
  email: string;

  @ApiProperty({
    example: '123456',
    description: '6-digit verification code sent by DDSafe Identity Service',
  })
  @IsString()
  @Matches(/^\d{6}$/, { message: 'code must be a 6-digit numeric string' })
  code: string;
}

export class SetupPasswordDto {
  @ApiProperty({ example: 'pst_1234567890abcdef1234567890abcdef' })
  @IsString()
  @MinLength(20)
  token: string;

  @ApiProperty({
    example: 'StrongPassword#2026',
    minLength: 12,
    maxLength: 128,
  })
  @IsString()
  @MinLength(12)
  @MaxLength(128)
  password: string;
}

export class ForgotPasswordDto {
  @ApiProperty({ example: 'admin@secureforce.ng' })
  @IsEmail()
  email: string;
}

export class ResetPasswordDto {
  @ApiProperty({ example: 'prt_1234567890abcdef1234567890abcdef' })
  @IsString()
  @MinLength(20)
  token: string;

  @ApiProperty({
    example: 'NewStrongPassword#2026',
    minLength: 12,
    maxLength: 128,
  })
  @IsString()
  @MinLength(12)
  @MaxLength(128)
  password: string;
}

export class InvitePscUserDto {
  @ApiProperty({ example: 'Chinedu Okafor' })
  @IsString()
  @IsNotEmpty()
  fullName: string;

  @ApiProperty({ example: 'supreme.guard@secureforce.ng' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: '+2348031112233' })
  @IsString()
  @IsNotEmpty()
  phone: string;

  @ApiProperty({ example: 'Chief Operations Officer / Supreme Guard' })
  @IsString()
  @IsNotEmpty()
  jobTitle: string;

  @ApiProperty({
    enum: ALLOWED_PSC_USER_ROLES,
    example: UserRole.SUPREME_GUARD,
  })
  @IsIn(ALLOWED_PSC_USER_ROLES, {
    message:
      'role must be one of PSC_SUPER_ADMIN, SUPREME_GUARD, PSC_ADMIN, PSC_BILLING_ADMIN, INSPECTOR, HR_MANAGER, FINANCE_MANAGER, ESTATE_ADMIN, GUARD',
  })
  role: AllowedPscUserRole;

  @ApiPropertyOptional({
    example: 'estate-oderasafe',
    description: 'Required when inviting an ESTATE_ADMIN user',
  })
  @IsOptional()
  @IsString()
  estateId?: string;

  @ApiPropertyOptional({
    example: 'guard-001',
    description: 'Required when inviting a standalone GUARD portal user',
  })
  @IsOptional()
  @IsString()
  guardId?: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['site-oderasafe-main'],
    description: 'Optional assigned site IDs (e.g. for INSPECTOR role)',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  assignedSiteIds?: string[];

  @ApiPropertyOptional({
    example: 'Human Resources',
    description: 'Optional department name',
  })
  @IsOptional()
  @IsString()
  department?: string;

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

export class ChangePasswordDto {
  @ApiProperty({ example: 'SecureP@ssw0rd2026' })
  @IsString()
  @IsNotEmpty()
  currentPassword: string;

  @ApiProperty({
    example: 'NewStrongPassword#2026',
    minLength: 12,
    maxLength: 128,
  })
  @IsString()
  @MinLength(12)
  @MaxLength(128)
  newPassword: string;
}

export class LogoutDto {
  @ApiPropertyOptional({
    example: 'rt_9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c',
    description: 'Optional refresh token to revoke alongside the active Bearer access token',
  })
  @IsOptional()
  @IsString()
  @MinLength(20)
  refreshToken?: string;

  @ApiPropertyOptional({
    example: false,
    description: 'If true, revokes all prior tokens for the user via passwordChangedAt cutoff',
  })
  @IsOptional()
  @IsBoolean()
  allDevices?: boolean;
}

export class UpdatePscUserDto {
  @ApiPropertyOptional({ example: 'Adebayo Ogunleye' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  fullName?: string;

  @ApiPropertyOptional({ example: '+2348012345678' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ example: 'Estate Facility Manager' })
  @IsOptional()
  @IsString()
  jobTitle?: string;

  @ApiPropertyOptional({ example: 'Operations' })
  @IsOptional()
  @IsString()
  department?: string;

  @ApiPropertyOptional({ example: ['site-001'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  assignedSiteIds?: string[];

  @ApiPropertyOptional({ example: 'estate-oderasafe' })
  @IsOptional()
  @IsString()
  estateId?: string;

  @ApiPropertyOptional({
    example: 'guard-001',
    description: 'Linked guard profile ID for standalone GUARD portal users',
  })
  @IsOptional()
  @IsString()
  guardId?: string;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
