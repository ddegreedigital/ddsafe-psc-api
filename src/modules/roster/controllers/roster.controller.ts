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
import { RequireScope } from '../../../common/decorators/scope.decorator';
import { UserRole } from '../../../common/enums/role.enum';
import { GrantScope } from '../../../common/enums/scope.enum';
import { RosterService } from '../services/roster.service';
import {
  AutoGenerateRosterDto,
  CreateShiftAssignmentDto,
  FlagNoShowDto,
  PublishRosterDto,
  QueryRosterDto,
  RecordPatrolScanDto,
  ShiftCheckInDto,
  ShiftCheckOutDto,
  UpdateAttendanceExcuseDto,
} from '../dto/create-shift-assignment.dto';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';

@ApiTags('Master Roster')
@ApiBearerAuth()
@Controller('roster')
export class RosterController {
  constructor(private readonly rosterService: RosterService) {}

  private resolvePscId(user?: CurrentUserPayload, queryPscId?: string): string {
    if (user?.principalType === 'PSC_USER' && user.pscId) {
      return user.pscId;
    }
    return queryPscId || 'psc-secureforce-001';
  }

  private async assertGuardOwnsShift(
    user: CurrentUserPayload | undefined,
    pscId: string,
    assignmentId: string,
  ): Promise<void> {
    if (!isScopedGuard(user)) return;
    const ownGuardId = requireOwnGuardId(user);
    const assignment = await this.rosterService.findById(pscId, assignmentId);
    if (assignment.guardId !== ownGuardId) {
      throw new ForbiddenException(
        'Access denied: guards may only access or update their own shifts',
      );
    }
  }

  @Post('shifts')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @RequireScope(GrantScope.GUARDS)
  @ApiOperation({
    summary: 'Allocate Guard to Shift (Step 9)',
    description:
      'Assigns an eligible guard to an estate post and shift. Performs strict collision detection to prevent double-booking or overlapping shifts across any estate.',
  })
  @ApiResponse({ status: 201, description: 'Shift assignment created in draft' })
  @ApiResponse({ status: 409, description: 'Double-booking collision detected' })
  @ApiResponse({ status: 400, description: 'Guard is not eligible for deployment' })
  async assignShift(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: CreateShiftAssignmentDto,
  ) {
    const assignment = await this.rosterService.assignGuardToShift(pscId, dto);
    return new ApiResponseDto(assignment, 'Guard allocated to shift successfully');
  }

  @Post('publish')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @RequireScope(GrantScope.GUARDS)
  @ApiOperation({
    summary: 'Publish Master Roster (Step 9)',
    description:
      'Publishes the schedule for an estate and site over a defined time range, locks coverage, and flags any uncovered posts.',
  })
  async publishRoster(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: PublishRosterDto,
  ) {
    const period = await this.rosterService.publishRoster(pscId, dto);
    return new ApiResponseDto(period, 'Roster published and coverage verified');
  }

  @Post('auto-generate/preview')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @RequireScope(GrantScope.GUARDS)
  @ApiOperation({
    summary: 'Preview Auto-Generated Roster',
    description:
      'Generates a non-persisted shift schedule preview across site posts and eligible guards without double-booking.',
  })
  async previewAutoGenerate(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: AutoGenerateRosterDto,
  ) {
    const preview = await this.rosterService.previewAutoGenerateRoster(pscId, dto);
    return new ApiResponseDto(preview, 'Auto-generated roster preview ready');
  }

  @Post('auto-generate/apply')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @RequireScope(GrantScope.GUARDS)
  @ApiOperation({
    summary: 'Apply Auto-Generated Roster',
    description:
      'Creates non-overlapping shift assignments across site posts and eligible guards for the requested date window.',
  })
  async applyAutoGenerate(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: AutoGenerateRosterDto,
  ) {
    const result = await this.rosterService.applyAutoGenerateRoster(
      pscId,
      dto,
      user?.email,
    );
    return new ApiResponseDto(result, 'Auto-generated roster applied');
  }

  @Get('shifts')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.HR_MANAGER,
    UserRole.SUPER_GUARD,
    UserRole.GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'List Shift Assignments',
    description: 'Retrieves scheduled shift assignments filtered by estate, guard, or date range.',
  })
  async listAssignments(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query() query: QueryRosterDto,
  ) {
    const resolvedPscId = this.resolvePscId(user, pscId);
    if (isScopedGuard(user)) {
      const ownGuardId = requireOwnGuardId(user);
      if (query.guardId && query.guardId !== ownGuardId) {
        throw new ForbiddenException(
          'Access denied: guards may only view their own shifts',
        );
      }
      query.guardId = ownGuardId;
    }
    const assignments = await this.rosterService.listAssignments(resolvedPscId, query);
    return new ApiResponseDto(assignments, 'Shift assignments fetched successfully');
  }

  @Get('shifts/:id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.HR_MANAGER,
    UserRole.SUPER_GUARD,
    UserRole.GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Get Shift Assignment Details' })
  async getAssignment(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') assignmentId: string,
  ) {
    const resolvedPscId = this.resolvePscId(user, pscId);
    await this.assertGuardOwnsShift(user, resolvedPscId, assignmentId);
    const assignment = await this.rosterService.findById(resolvedPscId, assignmentId);
    return new ApiResponseDto(assignment, 'Shift assignment details fetched');
  }

  @Post('shifts/:id/check-in')
  @Roles(
    UserRole.GUARD,
    UserRole.SUPER_GUARD,
    UserRole.SUPREME_GUARD,
    UserRole.PSC_ADMIN,
    UserRole.PSC_SUPER_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Record Guard Shift Check-In (Step 10)',
    description: 'Records guard arrival/check-in for an assigned shift and flags late arrival if >15 mins past shift start.',
  })
  async checkInShift(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') assignmentId: string,
    @Body() dto: ShiftCheckInDto,
  ) {
    const resolvedPscId = this.resolvePscId(user, pscId);
    await this.assertGuardOwnsShift(user, resolvedPscId, assignmentId);
    const assignment = await this.rosterService.checkInShift(
      resolvedPscId,
      assignmentId,
      dto,
      user?.email,
    );
    return new ApiResponseDto(assignment, 'Guard check-in recorded');
  }

  @Post('shifts/:id/patrol-scan')
  @Roles(
    UserRole.GUARD,
    UserRole.SUPER_GUARD,
    UserRole.SUPREME_GUARD,
    UserRole.PSC_ADMIN,
    UserRole.PSC_SUPER_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Record Patrol Checkpoint Scan (Step 10)',
    description: 'Logs QR/NFC patrol checkpoint scan against an active guard shift.',
  })
  async recordPatrolScan(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') assignmentId: string,
    @Body() dto: RecordPatrolScanDto,
  ) {
    const resolvedPscId = this.resolvePscId(user, pscId);
    await this.assertGuardOwnsShift(user, resolvedPscId, assignmentId);
    const assignment = await this.rosterService.recordPatrolScan(
      resolvedPscId,
      assignmentId,
      dto,
      user?.email,
    );
    return new ApiResponseDto(assignment, 'Patrol checkpoint scan recorded');
  }

  @Post('shifts/:id/check-out')
  @Roles(
    UserRole.GUARD,
    UserRole.SUPER_GUARD,
    UserRole.SUPREME_GUARD,
    UserRole.PSC_ADMIN,
    UserRole.PSC_SUPER_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Record Guard Shift Check-Out & Handover (Step 10)',
    description: 'Marks an assigned shift as COMPLETED with optional handover notes.',
  })
  async checkOutShift(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') assignmentId: string,
    @Body() dto: ShiftCheckOutDto,
  ) {
    const resolvedPscId = this.resolvePscId(user, pscId);
    await this.assertGuardOwnsShift(user, resolvedPscId, assignmentId);
    const assignment = await this.rosterService.checkOutShift(
      resolvedPscId,
      assignmentId,
      dto,
      user?.email,
    );
    return new ApiResponseDto(assignment, 'Guard check-out and handover recorded');
  }

  @Post('shifts/:id/flag-no-show')
  @Roles(
    UserRole.GUARD,
    UserRole.SUPER_GUARD,
    UserRole.SUPREME_GUARD,
    UserRole.PSC_ADMIN,
    UserRole.PSC_SUPER_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Flag Shift No-Show / Coverage Gap (Step 10 & 13)',
    description: 'Flags an uncovered shift as NO_SHOW so Supreme Guard can dispatch a standby replacement.',
  })
  async flagNoShow(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') assignmentId: string,
    @Body() dto: FlagNoShowDto,
  ) {
    const resolvedPscId = this.resolvePscId(user, pscId);
    await this.assertGuardOwnsShift(user, resolvedPscId, assignmentId);
    const assignment = await this.rosterService.flagNoShow(
      resolvedPscId,
      assignmentId,
      dto,
      user?.email,
    );
    return new ApiResponseDto(assignment, 'Shift flagged as NO_SHOW');
  }

  @Patch('shifts/:id/attendance-excuse')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.HR_MANAGER,
    UserRole.SUPER_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Mark Absence as Excused or Unexcused',
    description:
      'Toggles attendance absence classification (EXCUSED vs UNEXCUSED) with optional HR justification and document URL.',
  })
  async updateAttendanceExcuse(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') assignmentId: string,
    @Body() dto: UpdateAttendanceExcuseDto,
  ) {
    const assignment = await this.rosterService.updateAttendanceExcuse(
      pscId,
      assignmentId,
      dto,
      user?.email,
    );
    return new ApiResponseDto(assignment, 'Shift attendance excuse status updated');
  }

  @Delete('shifts/:id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Cancel Shift Assignment' })
  async deleteAssignment(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') assignmentId: string,
  ) {
    await this.rosterService.deleteAssignment(pscId, assignmentId);
    return new ApiResponseDto(null, 'Shift assignment cancelled');
  }
}
