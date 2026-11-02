import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsOptional, IsString, ValidateNested } from 'class-validator';
import { GuarantorDto, SecurityLicenceDto } from './create-guard.dto';

export class GuardSelfOnboardDto {
  @ApiProperty({ example: 'INV-PSC-SF-9871', description: 'Invitation token or code issued by PSC Super-Admin' })
  @IsString()
  @IsNotEmpty()
  inviteToken: string;

  @ApiProperty({ example: 'Babatunde' })
  @IsString()
  @IsNotEmpty()
  firstName: string;

  @ApiProperty({ example: 'Adeleke' })
  @IsString()
  @IsNotEmpty()
  lastName: string;

  @ApiProperty({ example: '+2348055556666' })
  @IsString()
  @IsNotEmpty()
  phone: string;

  @ApiPropertyOptional({ example: 'babatunde.adeleke@example.com' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiProperty({ example: '15 Community Road, Akowonjo, Lagos' })
  @IsString()
  @IsNotEmpty()
  address: string;

  @ApiProperty({ type: GuarantorDto })
  @ValidateNested()
  @Type(() => GuarantorDto)
  guarantor: GuarantorDto;

  @ApiProperty({ type: SecurityLicenceDto })
  @ValidateNested()
  @Type(() => SecurityLicenceDto)
  licence: SecurityLicenceDto;
}
