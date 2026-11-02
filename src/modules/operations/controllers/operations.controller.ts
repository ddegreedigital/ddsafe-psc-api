import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { OperationsService } from '../services/operations.service';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';

@ApiTags('Cross-Estate Ops (Supreme Guard)')
@ApiBearerAuth()
@Controller('operations')
export class OperationsController {
  constructor(private readonly operationsService: OperationsService) {}

  @Get('cross-estate')
  @ApiOperation({
    summary: 'Cross-Estate Operations Feed (Step 11)',
    description:
      'Supreme Guard console endpoint. Loads consolidated live operational feed across all estates currently authorized by active grants.',
  })
  @ApiQuery({ name: 'pscId', required: false, example: 'psc-secureforce-001' })
  async getLiveFeed(@Query('pscId') pscId?: string) {
    const targetPscId = pscId || 'psc-secureforce-001';
    const feed = await this.operationsService.getCrossEstateOperations(targetPscId);
    return new ApiResponseDto(feed, 'Cross-estate operations live feed fetched');
  }
}
