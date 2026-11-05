import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  IsDateString,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
} from "class-validator";
import {
  EmploymentStatus,
  VettingStatus,
} from "../../../common/enums/status.enum";

export class GuarantorDto {
  @ApiProperty({ example: "Alhaji Musa Bello" })
  @IsString()
  @IsNotEmpty()
  fullName: string;

  @ApiProperty({ example: "+2348033334444" })
  @IsString()
  @IsNotEmpty()
  phone: string;

  @ApiPropertyOptional({ example: "musa.bello@example.com" })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiProperty({ example: "12 Airport Road, Ikeja, Lagos" })
  @IsString()
  @IsNotEmpty()
  address: string;

  @ApiProperty({ example: "Uncle / Community Leader" })
  @IsString()
  @IsNotEmpty()
  relationship: string;
}

export class SecurityLicenceDto {
  @ApiProperty({ example: "NSCDC/GRD/2023/45892" })
  @IsString()
  @IsNotEmpty()
  licenceNumber: string;

  @ApiProperty({ example: "Nigeria Security and Civil Defence Corps (NSCDC)" })
  @IsString()
  @IsNotEmpty()
  issuingAuthority: string;

  @ApiProperty({ example: "2023-01-15" })
  @IsDateString()
  issueDate: string;

  @ApiProperty({
    example: "2027-01-14",
    description: "Licence expiration date",
  })
  @IsDateString()
  expiryDate: string;

  @ApiPropertyOptional({
    example: "https://cdn.ddsafe.ng/licences/grd-45892.pdf",
  })
  @IsOptional()
  @IsString()
  documentUrl?: string;
}

export class PayrollDto {
  @ApiProperty({ example: 85000, description: "Monthly basic salary in NGN" })
  @IsNumber()
  basicSalary: number;

  @ApiProperty({ example: 15000, description: "Monthly allowances in NGN" })
  @IsNumber()
  allowances: number;

  @ApiProperty({ example: "First Bank of Nigeria" })
  @IsString()
  @IsNotEmpty()
  bankName: string;

  @ApiProperty({ example: "3098765432" })
  @IsString()
  @IsNotEmpty()
  accountNumber: string;

  @ApiProperty({ example: "Emeka Sunday Okafor" })
  @IsString()
  @IsNotEmpty()
  accountName: string;
}

export class CreateGuardDto {
  @ApiProperty({ example: "Emeka" })
  @IsString()
  @IsNotEmpty()
  firstName: string;

  @ApiProperty({ example: "Okafor" })
  @IsString()
  @IsNotEmpty()
  lastName: string;

  @ApiProperty({
    example: "EMP-SF-0042",
    description: "Internal employee reference number",
  })
  @IsString()
  @IsNotEmpty()
  employeeReferenceNumber: string;

  @ApiProperty({ example: "+2348022223333" })
  @IsString()
  @IsNotEmpty()
  phone: string;

  @ApiPropertyOptional({ example: "emeka.okafor@example.com" })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiProperty({
    example: "Block 4, Flat 2, Low Cost Housing Estate, Agege, Lagos",
  })
  @IsString()
  @IsNotEmpty()
  address: string;

  @ApiPropertyOptional({
    enum: EmploymentStatus,
    default: EmploymentStatus.ACTIVE,
  })
  @IsOptional()
  @IsEnum(EmploymentStatus)
  employmentStatus?: EmploymentStatus = EmploymentStatus.ACTIVE;

  @ApiPropertyOptional({ enum: VettingStatus, default: VettingStatus.VETTED })
  @IsOptional()
  @IsEnum(VettingStatus)
  vettingStatus?: VettingStatus = VettingStatus.VETTED;

  @ApiProperty({ type: GuarantorDto })
  @ValidateNested()
  @Type(() => GuarantorDto)
  guarantor: GuarantorDto;

  @ApiProperty({ type: SecurityLicenceDto })
  @ValidateNested()
  @Type(() => SecurityLicenceDto)
  licence: SecurityLicenceDto;

  @ApiPropertyOptional({ type: PayrollDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PayrollDto)
  payroll?: PayrollDto;
}
