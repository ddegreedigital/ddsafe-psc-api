import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { EquipmentStatus } from '../../../common/enums/status.enum';

export class IssueEquipmentDto {
  @ApiProperty({ example: 'Motorola Walkie-Talkie T82' })
  @IsString()
  @IsNotEmpty()
  itemName: string;

  @ApiProperty({ example: 'SN-RAD-2024-0991' })
  @IsString()
  @IsNotEmpty()
  serialNumber: string;

  @ApiProperty({ example: '2026-10-27T08:00:00.000Z' })
  @IsDateString()
  dateIssued: string;

  @ApiPropertyOptional({ example: 'Issued in good working condition with charger' })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class ReturnEquipmentDto {
  @ApiProperty({ enum: EquipmentStatus, example: EquipmentStatus.RETURNED })
  @IsEnum(EquipmentStatus)
  status: EquipmentStatus;

  @ApiProperty({ example: '2026-10-27T18:00:00.000Z' })
  @IsDateString()
  dateReturned: string;

  @ApiPropertyOptional({ example: 'Minor scratch on antenna, functionally intact' })
  @IsOptional()
  @IsString()
  notes?: string;
}
