import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsDateString, IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { GrantScope } from '../../../common/enums/scope.enum';

export class CreateGrantDto {
  @ApiProperty({ example: 'psc-secureforce-001', description: 'PSC identifier requesting authorization' })
  @IsString()
  @IsNotEmpty()
  pscId: string;

  @ApiProperty({ example: 'contract-oderasafe-001', description: 'Associated estate contract reference' })
  @IsString()
  @IsNotEmpty()
  contractId: string;

  @ApiProperty({
    example: [GrantScope.GUARDS, GrantScope.PATROL, GrantScope.INCIDENTS, GrantScope.SOS_LOCATION],
    enum: GrantScope,
    isArray: true,
    description: 'Permitted data scopes granted by the Estate Admin',
  })
  @IsArray()
  @IsEnum(GrantScope, { each: true })
  scopes: GrantScope[];

  @ApiProperty({ example: '2027-10-27T00:00:00.000Z', description: 'Grant expiration timestamp' })
  @IsDateString()
  expiresAt: string;
}

export class RevokeGrantDto {
  @ApiPropertyOptional({ example: 'Contract terminated by estate management' })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class ExtendGrantDto {
  @ApiProperty({ example: '2029-10-27T00:00:00.000Z', description: 'New grant expiration timestamp' })
  @IsDateString()
  newExpiresAt: string;
}
