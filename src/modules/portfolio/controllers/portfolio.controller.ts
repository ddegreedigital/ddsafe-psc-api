import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { PortfolioService } from '../services/portfolio.service';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';

@ApiTags('Client Portfolio')
@ApiBearerAuth()
@Controller('portfolio')
export class PortfolioController {
  constructor(private readonly portfolioService: PortfolioService) {}

  @Get()
  @ApiOperation({
    summary: 'Get Authorized Client Portfolio (Step 8)',
    description:
      'Returns the list of estates the PSC is currently authorized to access. Only active, unexpired grants are included.',
  })
  @ApiQuery({ name: 'pscId', required: false, example: 'psc-secureforce-001' })
  async getPortfolio(@Query('pscId') pscId?: string) {
    const targetPscId = pscId || 'psc-secureforce-001';
    const portfolio = await this.portfolioService.getClientPortfolio(targetPscId);
    return new ApiResponseDto(
      portfolio,
      'Authorized client portfolio loaded successfully',
    );
  }
}
