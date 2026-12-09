import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { RequireAuth } from '../../../common/decorators/public.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { UserRole } from '../../../common/enums/role.enum';
import { PscVerificationStatus } from '../../../common/enums/status.enum';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { AuthService } from '../../auth/services/auth.service';
import { VerifyPscCacDto } from '../../psc-company/dto/qoreid.dto';
import { PscCompanyService } from '../../psc-company/services/psc-company.service';
import type { OutboxJobStatus } from '../../psc-integration/interfaces/estate-integration.interface';
import { EstateSyncService } from '../../psc-integration/services/estate-sync.service';
import { SitesService } from '../../sites/services/sites.service';

@ApiTags('Platform Admin (D-Degree)')
@ApiBearerAuth()
@RequireAuth()
@UseGuards(RolesGuard)
@Roles(UserRole.D_DEGREE_INTERNAL_ADMIN)
@Controller('admin/psc')
export class AdminController {
  constructor(
    private readonly pscCompanyService: PscCompanyService,
    private readonly estateSyncService: EstateSyncService,
    private readonly authService: AuthService,
    private readonly sitesService: SitesService,
  ) {}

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

  @Patch(':id/verify-nscdc')
  @ApiOperation({
    summary: 'Manual NSCDC Licence Verification Review (D-Degree Admin)',
    description:
      'Manually approves (VERIFIED) or rejects (REJECTED) a PSC NSCDC operating licence after compliance review. Requires D_DEGREE_INTERNAL_ADMIN role.',
  })
  async reviewNscdcVerification(
    @Param('id') pscId: string,
    @Body('status') status: 'VERIFIED' | 'REJECTED',
    @Body('reason') reason?: string,
  ) {
    const result = await this.pscCompanyService.reviewNscdcLicence(
      pscId,
      status,
      reason,
    );
    return new ApiResponseDto(
      result,
      `PSC NSCDC licence verification status updated to ${result.nscdcVerificationStatus}`,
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

  @Post(':id/estate-sync')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Trigger Full Estate API Resync for PSC (D-Degree Admin)',
    description:
      'Enqueues synchronization of the PSC company, its synchronized members, and its configured sites to the Estate API.',
  })
  async resyncPscToEstate(@Param('id') pscId: string) {
    const [company, users, sites] = await Promise.all([
      this.pscCompanyService.findById(pscId),
      this.authService.listUsers(pscId),
      this.sitesService.listSites(pscId),
    ]);

    const result = await this.estateSyncService.resyncPscCompany(
      company,
      users,
      sites,
    );
    return new ApiResponseDto(
      result,
      'PSC company, members, and site details queued for Estate API synchronization',
    );
  }

  @Get('estate-sync/outbox')
  @ApiOperation({
    summary: 'Inspect Estate Integration Outbox Jobs (D-Degree Admin)',
  })
  @ApiQuery({ name: 'pscId', required: false })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['PENDING', 'PROCESSING', 'DELIVERED', 'FAILED', 'LOCAL_SIMULATED'],
  })
  listOutboxJobs(
    @Query('pscId') pscId?: string,
    @Query('status') status?: OutboxJobStatus,
  ) {
    const jobs = this.estateSyncService.listOutboxJobs({ pscId, status });
    return new ApiResponseDto(jobs, 'Estate integration outbox jobs fetched');
  }

  @Post('estate-sync/outbox/drain')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Manually Drain Pending Estate Integration Outbox Jobs',
  })
  async drainOutbox() {
    const result = await this.estateSyncService.drainPendingOutbox();
    return new ApiResponseDto(
      result,
      'Pending Estate integration outbox jobs processed',
    );
  }
}
