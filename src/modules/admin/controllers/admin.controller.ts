import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireAuth } from '../../../common/decorators/public.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { UserRole } from '../../../common/enums/role.enum';
import { PscVerificationStatus } from '../../../common/enums/status.enum';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { VerifyPscCacDto } from '../../psc-company/dto/qoreid.dto';
import { PscCompanyService } from '../../psc-company/services/psc-company.service';

@ApiTags('Platform Admin (D-Degree)')
@ApiBearerAuth()
@RequireAuth()
@UseGuards(RolesGuard)
@Roles(UserRole.D_DEGREE_INTERNAL_ADMIN)
@Controller('admin/psc')
export class AdminController {
  constructor(private readonly pscCompanyService: PscCompanyService) {}

  @Post(':id/verify-cac')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Trigger QoreID CAC Verification (D-Degree Admin)',
    description:
      'Runs automated QoreID CAC verification for a PSC and updates its verification status and provider reference. Requires D_DEGREE_INTERNAL_ADMIN role.',
  })
  async verifyCacWithQoreId(
    @Param('id') pscId: string,
    @Body() dto?: VerifyPscCacDto,
  ) {
    const result = await this.pscCompanyService.verifyCacWithQoreId(pscId, dto);
    return new ApiResponseDto(
      result,
      `QoreID CAC verification completed with status ${result.cacVerification.status}`,
    );
  }

  @Patch(':id/verify-override')
  @ApiOperation({
    summary: 'Manual Verification Override (D-Degree Admin)',
    description:
      'Manually approves or rejects a PSC verification status (e.g. manual CAC review). Requires D_DEGREE_INTERNAL_ADMIN role.',
  })
  async overrideVerification(
    @Param('id') pscId: string,
    @Body('status') status: PscVerificationStatus,
  ) {
    const company = await this.pscCompanyService.setVerificationStatus(
      pscId,
      status,
    );
    return new ApiResponseDto(
      company,
      `PSC verification status updated to ${status}`,
    );
  }

  @Patch(':id/suspend')
  @ApiOperation({
    summary: 'Suspend / Unsuspend PSC Company (D-Degree Admin)',
    description:
      'Suspends a PSC platform access in cases of regulatory sanctions or compliance failure. Requires D_DEGREE_INTERNAL_ADMIN role.',
  })
  async suspendPsc(
    @Param('id') pscId: string,
    @Body('suspended') suspended = true,
  ) {
    const targetStatus = suspended
      ? PscVerificationStatus.SUSPENDED
      : PscVerificationStatus.VERIFIED;
    const company = await this.pscCompanyService.setVerificationStatus(
      pscId,
      targetStatus,
    );
    return new ApiResponseDto(
      company,
      `PSC company ${suspended ? 'suspended' : 're-activated'}`,
    );
  }
}
