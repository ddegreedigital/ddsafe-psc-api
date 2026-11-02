import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ApiResponseDto<T> {
  @ApiProperty({ example: true })
  success: boolean;

  @ApiPropertyOptional({ example: 'Operation completed successfully' })
  message?: string;

  data: T;

  @ApiPropertyOptional({ example: { total: 100, page: 1, limit: 10 } })
  meta?: Record<string, any>;

  constructor(data: T, message?: string, meta?: Record<string, any>) {
    this.success = true;
    this.data = data;
    this.message = message;
    this.meta = meta;
  }
}
