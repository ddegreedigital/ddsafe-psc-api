import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '../../../common/enums/role.enum';
import { PortfolioService } from '../services/portfolio.service';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';

@ApiTags('Client Portfolio')
@ApiBearerAuth()
@Controller('portfolio')
export class PortfolioController {
  constructor(private readonly portfolioService: PortfolioService) {}

  @Get()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.INSPECTOR,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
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
