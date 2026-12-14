import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  CurrentUserPayload,
  isScopedGuard,
  requireOwnGuardId,
} from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '../../../common/enums/role.enum';
import { WorkforceService } from '../services/workforce.service';
import { CreateGuardDto } from '../dto/create-guard.dto';
import { GuardSelfOnboardDto } from '../dto/guard-self-onboard.dto';
import {
  ApproveGuardApplicationDto,
  QueryGuardApplicationsDto,
  RejectGuardApplicationDto,
} from '../dto/guard-application.dto';
import { IssueEquipmentDto, ReturnEquipmentDto } from '../dto/record-equipment.dto';
import { RecordTrainingDto } from '../dto/record-training.dto';
import { RecordScorecardDto } from '../dto/record-scorecard.dto';
import { QueryGuardDto } from '../dto/query-guard.dto';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';

@ApiTags('Guard Workforce')
@ApiBearerAuth()
@Controller('workforce/guards')
export class WorkforceController {
  constructor(private readonly workforceService: WorkforceService) {}

  @Post()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Create Guard Profile (PSC Super-Admin)',
    description:
      'Creates a new guard profile in the PSC workforce pool, validates licences, and computes deployment eligibility.',
  })
  @ApiResponse({ status: 201, description: 'Guard created successfully' })
  async createGuard(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: CreateGuardDto,
  ) {
    const guard = await this.workforceService.createGuard(pscId, dto);
    return new ApiResponseDto(guard, 'Guard profile created in workforce pool');
  }

  @Post('invite-token')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Generate or Fetch Guard Onboarding Invite Token',
    description:
      'Generates or fetches the company INV-... invitation token used by guards for self-onboarding.',
  })
  @ApiResponse({ status: 201, description: 'Invite token generated/fetched successfully' })
  async getOrGenerateInviteToken(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
  ) {
    const result = await this.workforceService.getOrGenerateInviteToken(
      user?.pscId || pscId,
    );
    return new ApiResponseDto(result, 'Guard onboarding invite token fetched');
  }

  @Get('invite-token')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Fetch Guard Onboarding Invite Token',
  })
  async getInviteToken(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
  ) {
    const result = await this.workforceService.getOrGenerateInviteToken(
      user?.pscId || pscId,
    );
    return new ApiResponseDto(result, 'Guard onboarding invite token fetched');
  }

  @Post('invite-token/rotate')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Rotate Guard Onboarding Invite Token',
    description:
      'Invalidates the previous guard invite token and issues a new INV-... token.',
  })
  async rotateInviteToken(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
  ) {
    const result = await this.workforceService.rotateInviteToken(
      user?.pscId || pscId,
    );
    return new ApiResponseDto(result, 'Guard onboarding invite token rotated');
  }

  @Delete('invite-token')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Revoke & Rotate Guard Onboarding Invite Token',
  })
  async revokeAndRotateInviteToken(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
  ) {
    const result = await this.workforceService.rotateInviteToken(
      user?.pscId || pscId,
    );
    return new ApiResponseDto(
      result,
      'Guard onboarding invite token revoked and rotated',
    );
  }

  @Get('trainings')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.SUPREME_GUARD,
    UserRole.GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'List All Guard Training & Certification Records',
  })
  async listAllGuardTrainings(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query('guardId') guardId?: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
  ) {
    let scopedGuardId = guardId;
    if (isScopedGuard(user)) {
      const ownGuardId = requireOwnGuardId(user);
      if (guardId && guardId !== ownGuardId) {
        throw new ForbiddenException(
          'Access denied: guards may only view their own training records',
        );
      }
      scopedGuardId = ownGuardId;
    }
    const records = await this.workforceService.listAllTrainings(
      user?.pscId || pscId,
      { guardId: scopedGuardId, status, search },
    );
    return new ApiResponseDto(
      records,
      'Guard training records fetched successfully',
    );
  }

  @Post('self-onboard')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Guard Self-Onboarding',
    description:
      'Allows a guard to submit onboarding details using an invitation code issued by the PSC Super-Admin.',
  })
  @ApiResponse({ status: 201, description: 'Self-onboarding submitted successfully' })
  async selfOnboard(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: GuardSelfOnboardDto,
  ) {
    const guard = await this.workforceService.selfOnboard(pscId, dto);
    return new ApiResponseDto(guard, 'Guard self-onboarding submitted for vetting');
  }

  @Get()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.HR_MANAGER,
    UserRole.FINANCE_MANAGER,
    UserRole.INSPECTOR,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'List Guards in Workforce Pool',
    description:
      'Fetches paginated workforce pool with filters for deployment eligibility, employment status, vetting, or search keywords.',
  })
  async listGuards(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query() query: QueryGuardDto,
  ) {
    const result = await this.workforceService.listGuards(pscId, query);
    return new ApiResponseDto(result.guards, 'Guards fetched successfully', {
      total: result.total,
      page: result.page,
      limit: result.limit,
    });
  }

  @Get('ineligible')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.HR_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Get Ineligible Guards Compliance Report',
    description:
      'Returns all guards in the workforce pool currently blocked from deployment due to missing/expired licences or pending vetting.',
  })
  async getIneligibleReport(@Query('pscId') pscId: string = 'psc-secureforce-001') {
    const ineligible = await this.workforceService.getIneligibleGuardsReport(pscId);
    return new ApiResponseDto(
      ineligible,
      'Ineligible guards compliance report generated',
      { count: ineligible.length },
    );
  }

  @Get('applications')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'List Guard Onboarding Applications Queue',
    description:
      'Lists self-onboarded guard applications pending HR/Admin review (defaults to PENDING_VETTING).',
  })
  async listApplications(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query() query: QueryGuardApplicationsDto,
  ) {
    const result = await this.workforceService.listApplications(pscId, query);
    return new ApiResponseDto(result.applications, 'Guard applications fetched successfully', {
      total: result.total,
      page: result.page,
      limit: result.limit,
    });
  }

  @Patch('applications/:id/approve')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Approve Self-Onboarded Guard Application',
    description:
      'Marks a pending guard application as VETTED and ACTIVE (or requested employment status) and recomputes deployment eligibility.',
  })
  async approveApplication(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') guardId: string,
    @Body() dto: ApproveGuardApplicationDto,
  ) {
    const guard = await this.workforceService.approveApplication(
      pscId,
      guardId,
      dto,
      user?.email,
    );
    return new ApiResponseDto(guard, 'Guard application approved and eligibility recalculated');
  }

  @Patch('applications/:id/reject')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Reject Self-Onboarded Guard Application',
    description:
      'Rejects a guard onboarding application with a review reason and marks the guard INACTIVE and ineligible for deployment.',
  })
  async rejectApplication(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') guardId: string,
    @Body() dto: RejectGuardApplicationDto,
  ) {
    const guard = await this.workforceService.rejectApplication(
      pscId,
      guardId,
      dto,
      user?.email,
    );
    return new ApiResponseDto(guard, 'Guard application rejected');
  }

  @Get(':id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.HR_MANAGER,
    UserRole.FINANCE_MANAGER,
    UserRole.INSPECTOR,
    UserRole.GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Get Guard Profile Details',
    description:
      'Retrieves complete guard profile including licence, guarantor, trainings, equipment, deployment history, scorecards, and payroll.',
  })
  async getGuard(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') guardId: string,
  ) {
    const resolvedPscId =
      user?.principalType === 'PSC_USER' && user.pscId ? user.pscId : pscId;
    if (isScopedGuard(user)) {
      const ownGuardId = requireOwnGuardId(user);
      if (guardId !== ownGuardId) {
        throw new ForbiddenException(
          'Access denied: guards may only view their own profile',
        );
      }
    }
    const guard = await this.workforceService.findById(resolvedPscId, guardId);
    return new ApiResponseDto(guard, 'Guard profile fetched');
  }

  @Post(':id/equipment')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.HR_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Issue Equipment to Guard',
    description: 'Records issuance of security equipment (walkie-talkie, baton, uniform, etc.) to a guard.',
  })
  async issueEquipment(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') guardId: string,
    @Body() dto: IssueEquipmentDto,
  ) {
    const guard = await this.workforceService.issueEquipment(pscId, guardId, dto);
    return new ApiResponseDto(guard, 'Equipment issued to guard successfully');
  }

  @Patch(':id/equipment/:equipmentId')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.HR_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Record Equipment Return',
    description: 'Marks equipment as returned, damaged, or lost with condition notes.',
  })
  async returnEquipment(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') guardId: string,
    @Param('equipmentId') equipmentId: string,
    @Body() dto: ReturnEquipmentDto,
  ) {
    const guard = await this.workforceService.returnEquipment(pscId, guardId, equipmentId, dto);
    return new ApiResponseDto(guard, 'Equipment return status updated');
  }

  @Post(':id/trainings')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.HR_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Add Training & Certification Record',
    description: 'Records completed security trainings and certifications for a guard.',
  })
  async addTraining(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') guardId: string,
    @Body() dto: RecordTrainingDto,
  ) {
    const guard = await this.workforceService.addTraining(pscId, guardId, dto);
    return new ApiResponseDto(guard, 'Training record added to guard profile');
  }

  @Post(':id/scorecards')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.HR_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  async addScorecard(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') guardId: string,
    @Body() dto: RecordScorecardDto,
  ) {
    const guard = await this.workforceService.addScorecard(pscId, guardId, dto);
    return new ApiResponseDto(guard, 'Scorecard review added successfully');
  }
}
