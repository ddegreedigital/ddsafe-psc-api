import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ApiErrorDto {
  @ApiProperty({ example: 400 })
  statusCode: number;

  @ApiProperty({ example: 'BAD_REQUEST' })
  code: string;

  @ApiProperty({ example: 'Validation failed' })
  message: string;

  @ApiPropertyOptional({ example: ['email must be a valid email address'] })
  details?: any;

  @ApiProperty({ example: '2026-10-27T08:30:00.000Z' })
  timestamp: string;

  @ApiProperty({ example: '/api/v1/psc/register' })
  path: string;
}
