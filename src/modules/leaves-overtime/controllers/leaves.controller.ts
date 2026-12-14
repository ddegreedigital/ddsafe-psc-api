import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  CurrentUserPayload,
  isScopedGuard,
  requireOwnGuardId,
} from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { UserRole } from '../../../common/enums/role.enum';
import {
  CreateLeaveRequestDto,
  QueryLeaveDto,
  ReviewLeaveDto,
} from '../dto/leave.dto';
import { LeavesService } from '../services/leaves.service';

@ApiTags('Guard Leaves & Balances')
@ApiBearerAuth()
@Controller('psc/leaves')
export class LeavesController {
  constructor(private readonly leavesService: LeavesService) {}

  @Get()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.SUPREME_GUARD,
    UserRole.GUARD,
    UserRole.SUPER_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'List guard leave requests with filters' })
  async listLeaves(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query() query: QueryLeaveDto,
  ) {
    const resolvedPscId =
      user?.principalType === 'PSC_USER' && user.pscId ? user.pscId : pscId;
    if (isScopedGuard(user)) {
      const ownGuardId = requireOwnGuardId(user);
      if (query.guardId && query.guardId !== ownGuardId) {
        throw new ForbiddenException(
          'Access denied: guards may only view their own leave requests',
        );
      }
      query.guardId = ownGuardId;
    }
    const items = await this.leavesService.listLeaves(resolvedPscId, query);
    return new ApiResponseDto(items, 'Leave requests fetched successfully');
  }

  @Get('balances/:guardId')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.SUPREME_GUARD,
    UserRole.GUARD,
    UserRole.SUPER_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Get guard leave entitlements, days taken, and remaining balances',
  })
  async getBalances(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('guardId') guardId: string,
    @Query('year') year?: string,
  ) {
    const result = await this.leavesService.getBalancesForGuard(
      pscId,
      guardId,
      year ? Number(year) : undefined,
    );
    return new ApiResponseDto(result, 'Guard leave balances fetched');
  }

  @Post()
  @Roles(
    UserRole.GUARD,
    UserRole.SUPER_GUARD,
    UserRole.SUPREME_GUARD,
    UserRole.HR_MANAGER,
    UserRole.PSC_ADMIN,
    UserRole.PSC_SUPER_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary:
      'Submit guard leave request (auto-detects overlapping roster shifts)',
  })
  async createLeave(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: CreateLeaveRequestDto,
  ) {
    const resolvedPscId =
      user?.principalType === 'PSC_USER' && user.pscId ? user.pscId : pscId;
    if (isScopedGuard(user)) {
      const ownGuardId = requireOwnGuardId(user);
      if (dto.guardId && dto.guardId !== ownGuardId) {
        throw new ForbiddenException(
          'Access denied: guards may only submit leave requests for themselves',
        );
      }
      dto.guardId = ownGuardId;
    }
    const result = await this.leavesService.createLeaveRequest(resolvedPscId, dto);
    return new ApiResponseDto(result, 'Leave request submitted successfully');
  }

  @Get(':id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.SUPREME_GUARD,
    UserRole.GUARD,
    UserRole.SUPER_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Get leave request detail and conflicting shifts' })
  async getLeave(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
  ) {
    const item = await this.leavesService.findById(pscId, id);
    return new ApiResponseDto(item, 'Leave request fetched');
  }

  @Patch(':id/approve')
  @Roles(
    UserRole.HR_MANAGER,
    UserRole.SUPREME_GUARD,
    UserRole.PSC_ADMIN,
    UserRole.PSC_SUPER_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Approve leave request and update guard status when active',
  })
  async approveLeave(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: ReviewLeaveDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const result = await this.leavesService.approveLeave(
      pscId,
      id,
      user?.id || 'system',
      dto ?? {},
    );
    return new ApiResponseDto(result, 'Leave request approved');
  }

  @Patch(':id/reject')
  @Roles(
    UserRole.HR_MANAGER,
    UserRole.SUPREME_GUARD,
    UserRole.PSC_ADMIN,
    UserRole.PSC_SUPER_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Reject leave request' })
  async rejectLeave(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: ReviewLeaveDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const result = await this.leavesService.rejectLeave(
      pscId,
      id,
      user?.id || 'system',
      dto ?? {},
    );
    return new ApiResponseDto(result, 'Leave request rejected');
  }

  @Patch(':id/cancel')
  @Roles(
    UserRole.GUARD,
    UserRole.SUPER_GUARD,
    UserRole.SUPREME_GUARD,
    UserRole.HR_MANAGER,
    UserRole.PSC_ADMIN,
    UserRole.PSC_SUPER_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Cancel leave request' })
  async cancelLeave(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const result = await this.leavesService.cancelLeave(
      pscId,
      id,
      user?.id || 'system',
    );
    return new ApiResponseDto(result, 'Leave request cancelled');
  }
}
