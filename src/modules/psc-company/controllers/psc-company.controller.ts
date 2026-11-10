import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { PscCompanyService } from '../services/psc-company.service';
import { RegisterPscDto, ActivateProductDto } from '../dto/register-psc.dto';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { Public } from '../../../common/decorators/public.decorator';

@ApiTags('PSC Company & Activation')
@Controller('psc')
export class PscCompanyController {
  constructor(private readonly pscCompanyService: PscCompanyService) {}

  @Public()
  @Post('register')
  @ApiOperation({
    summary: 'Register PSC Company (Step 1)',
    description:
      'Creates the PSC company record and initial Super Admin account. Triggers CAC and NSCDC background verification.',
  })
  @ApiResponse({ status: 201, description: 'PSC registered in PENDING_VERIFICATION status' })
  async register(@Body() dto: RegisterPscDto) {
    const company = await this.pscCompanyService.register(dto);
    return new ApiResponseDto(
      company,
      'PSC registration submitted. Account is pending verification.',
    );
  }

  @Get(':id/eligibility')
  @ApiOperation({
    summary: 'Check Multi-Site Eligibility (Step 2)',
    description:
      'Evaluates whether the PSC qualifies for the dedicated multi-site product (>= 3 verified estates rule).',
  })
  async checkEligibility(@Param('id') pscId: string) {
    const company = await this.pscCompanyService.checkEligibility(pscId);
    return new ApiResponseDto(company, 'Eligibility check completed');
  }

  @Post(':id/activate')
  @ApiOperation({
    summary: 'Activate Multi-Site Product (Step 3)',
    description:
      'Activates the multi-site workspace for an eligible PSC once commercial terms and payment are finalized.',
  })
  async activateProduct(
    @Param('id') pscId: string,
    @Body() dto: ActivateProductDto,
  ) {
    const company = await this.pscCompanyService.activateProduct(pscId, dto);
    return new ApiResponseDto(company, 'PSC multi-site product activated successfully');
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get PSC Company Profile',
    description: 'Retrieves current company profile, compliance details, and activation status.',
  })
  async getProfile(@Param('id') pscId: string) {
    const company = await this.pscCompanyService.findById(pscId);
    return new ApiResponseDto(company, 'PSC company profile fetched');
  }
}
