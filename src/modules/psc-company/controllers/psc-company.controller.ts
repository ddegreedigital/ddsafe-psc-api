import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  RawBodyRequest,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { PscCompanyService } from '../services/psc-company.service';
import {
  RegisterPscDto,
  ActivateProductDto,
  UpdatePscProfileDto,
} from '../dto/register-psc.dto';
import {
  QoreIdCacVerificationResponseDto,
  VerifyPscCacDto,
} from '../dto/qoreid.dto';
import type { QoreIdWebhookEvent } from '../interfaces/qoreid.interface';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { Public } from '../../../common/decorators/public.decorator';
import {
  CurrentUser,
  CurrentUserPayload,
} from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '../../../common/enums/role.enum';
import { PscVerificationStatus } from '../../../common/enums/status.enum';

@ApiTags('PSC Company & Activation')
@ApiBearerAuth()
@Controller('psc')
export class PscCompanyController {
  constructor(private readonly pscCompanyService: PscCompanyService) {}

  @Public()
  @Post('register')
  @ApiOperation({
    summary: 'Register PSC Company (Step 1)',
    description:
      'Creates the PSC company record and initial Super Admin account, then automatically runs QoreID CAC verification and NSCDC licence verification (falling back to PENDING_VERIFICATION only if QoreID is temporarily unavailable).',
  })
  @ApiResponse({
    status: 201,
    description:
      'PSC registered and automatically verified via QoreID (or left in PENDING_VERIFICATION / REJECTED depending on verification outcome)',
  })
  async register(@Body() dto: RegisterPscDto) {
    const company = await this.pscCompanyService.register(dto);
    const message =
      company.verificationStatus === PscVerificationStatus.VERIFIED
        ? 'PSC registered and verified successfully via QoreID.'
        : company.verificationStatus === PscVerificationStatus.REJECTED
          ? `PSC registered, but QoreID CAC verification was rejected: ${company.cacVerification?.rejectionReason || 'Unverified'}`
          : 'PSC registration submitted. QoreID CAC verification is pending and can be retried.';
    return new ApiResponseDto(company, message);
  }

  @Post(':id/verify-cac')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Verify PSC CAC Registration via QoreID (Step 2)',
    description:
      'Verifies the PSC Corporate Affairs Commission (CAC) registration number and legal company name against QoreID API and updates verification status.',
  })
  @ApiParam({ name: 'id', description: 'PSC Company ID' })
  @ApiResponse({
    status: 200,
    description: 'QoreID CAC verification completed',
    type: QoreIdCacVerificationResponseDto,
  })
  @HttpCode(HttpStatus.OK)
  async verifyCac(
    @Param('id') pscId: string,
    @Body() dto?: VerifyPscCacDto,
  ) {
    const result = await this.pscCompanyService.verifyCacWithQoreId(pscId, dto);
    const message =
      result.cacVerification.status === 'VERIFIED'
        ? 'CAC registration verified successfully via QoreID'
        : `CAC verification failed via QoreID: ${result.cacVerification.rejectionReason || 'Unverified'}`;
    return new ApiResponseDto(result, message);
  }

  @Get(':id/verification')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Get PSC QoreID CAC Verification Status (Step 2)',
    description:
      'Retrieves the current CAC verification status, QoreID provider reference, and matched CAC registry metadata for a PSC.',
  })
  @ApiParam({ name: 'id', description: 'PSC Company ID' })
  async getVerificationStatus(@Param('id') pscId: string) {
    const status = await this.pscCompanyService.getVerificationStatus(pscId);
    return new ApiResponseDto(status, 'PSC verification status fetched');
  }

  @Public()
  @Post('qoreid/webhook')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'QoreID CAC Verification Webhook Endpoint',
    description:
      'Receives asynchronous CAC verification callbacks from QoreID with HMAC-SHA512 signature verification.',
  })
  @ApiResponse({ status: 200, description: 'QoreID webhook processed' })
  async handleQoreIdWebhook(
    @Headers('x-qoreid-signature') qoreIdSignature: string,
    @Headers('x-verifyme-signature') verifyMeSignature: string,
    @Body() payload: QoreIdWebhookEvent,
    @Req() req?: RawBodyRequest<Request>,
  ) {
    const signature = qoreIdSignature || verifyMeSignature || '';
    return this.pscCompanyService.handleQoreIdWebhook(
      signature,
      payload,
      req?.rawBody,
    );
  }

  @Get(':id/eligibility')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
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
  @Roles(UserRole.PSC_SUPER_ADMIN, UserRole.D_DEGREE_INTERNAL_ADMIN)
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
    return new ApiResponseDto(
      company,
      'PSC multi-site product activated successfully',
    );
  }

  @Get(':id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.HR_MANAGER,
    UserRole.INSPECTOR,
    UserRole.ESTATE_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Get PSC Company Profile',
    description:
      'Retrieves current company profile, compliance details, and activation status.',
  })
  async getProfile(
    @Param('id') pscId: string,
    @CurrentUser() user?: CurrentUserPayload,
  ) {
    if (
      user?.principalType === 'ESTATE_ADMIN' &&
      user.pscId &&
      user.pscId !== pscId
    ) {
      throw new ForbiddenException(
        'Access denied: Cannot inspect another PSC company profile',
      );
    }
    const company = await this.pscCompanyService.findById(pscId);
    return new ApiResponseDto(company, 'PSC company profile fetched');
  }

  @Patch(':id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Update PSC Company Profile & Licences (Step 4)',
    description:
      'Updates company profile, branding, NSCDC licence details, expiry dates, and compliance documents.',
  })
  async updateProfile(
    @Param('id') pscId: string,
    @Body() dto: UpdatePscProfileDto,
  ) {
    const company = await this.pscCompanyService.updateProfile(pscId, dto);
    return new ApiResponseDto(company, 'PSC company profile updated successfully');
  }

  @Post(':id/verify-nscdc')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Validate PSC NSCDC Licence Certification (Step 1 & 2)',
    description:
      'Validates NSCDC licence number format and expiry compliance and queues it for manual D-Degree Admin verification.',
  })
  async verifyNscdc(@Param('id') pscId: string) {
    const result = await this.pscCompanyService.verifyNscdcLicence(pscId);
    const message =
      result.nscdcVerificationStatus === 'VERIFIED'
        ? 'NSCDC licence verified successfully'
        : result.nscdcVerificationStatus === 'PENDING'
          ? 'NSCDC licence format and expiry validated; awaiting manual compliance review'
          : `NSCDC verification failed: ${result.reason || 'Unverified'}`;
    return new ApiResponseDto(result, message);
  }
}
