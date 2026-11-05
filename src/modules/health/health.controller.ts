import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiResponseDto } from '../../common/dto/api-response.dto';
import { PrismaService } from '../../common/prisma/prisma.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: 'Backend Health Check' })
  check() {
    return new ApiResponseDto(
      {
        status: 'ok',
        service: 'ddsafe-psc-backend',
        version: '1.0.0',
        database: this.prisma.isDbConnected ? 'connected' : 'disconnected',
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
      },
      'DDSafe PSC Backend is healthy',
    );
  }
}
