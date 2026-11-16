import { Controller, Get, Optional } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiResponseDto } from '../../common/dto/api-response.dto';
import { Public } from '../../common/decorators/public.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { EstateApiClientService } from '../psc-integration/services/estate-api-client.service';

@ApiTags('Health')
@Public()
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly estateApiClient?: EstateApiClientService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Backend Health Check' })
  check() {
    return new ApiResponseDto(
      {
        status: 'ok',
        service: 'ddsafe-psc-backend',
        version: '1.0.0',
        database: this.prisma.isDbConnected ? 'connected' : 'disconnected',
        estateApi: this.estateApiClient?.getHealthStatus() ?? {
          configured: false,
        },
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
      },
      'DDSafe PSC Backend is healthy',
    );
  }
}
