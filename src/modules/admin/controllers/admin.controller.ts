import { Body, Controller, Param, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { PscCompanyService } from '../../psc-company/services/psc-company.service';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { PscVerificationStatus } from '../../../common/enums/status.enum';

@ApiTags('Platform Admin (D-Degree)')
@ApiBearerAuth()
@Controller('admin/psc')
export class AdminController {
  constructor(private readonly pscCompanyService: PscCompanyService) {}

  @Patch(':id/verify-override')
  @ApiOperation({
    summary: 'Manual Verification Override (D-Degree Admin)',
    description: 'Manually approves or rejects a PSC verification status (e.g. manual CAC review).',
  })
  async overrideVerification(
    @Param('id') pscId: string,
    @Body('status') status: PscVerificationStatus,
  ) {
    const company = await this.pscCompanyService.findById(pscId);
    company.verificationStatus = status;
    return new ApiResponseDto(company, `PSC verification status updated to ${status}`);
  }

  @Patch(':id/suspend')
  @ApiOperation({
    summary: 'Suspend / Unsuspend PSC Company (D-Degree Admin)',
    description: 'Suspends a PSC platform access in cases of regulatory sanctions or compliance failure.',
  })
  async suspendPsc(
    @Param('id') pscId: string,
    @Body('suspended') suspended: boolean,
  ) {
    const company = await this.pscCompanyService.findById(pscId);
    company.verificationStatus = suspended
      ? PscVerificationStatus.SUSPENDED
      : PscVerificationStatus.VERIFIED;
    return new ApiResponseDto(
      company,
      `PSC company ${suspended ? 'suspended' : 're-activated'}`,
    );
  }
}
