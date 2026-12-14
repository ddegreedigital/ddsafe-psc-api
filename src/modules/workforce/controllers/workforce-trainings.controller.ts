import { Controller, ForbiddenException, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  CurrentUserPayload,
  isScopedGuard,
  requireOwnGuardId,
} from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { UserRole } from '../../../common/enums/role.enum';
import { WorkforceService } from '../services/workforce.service';

@ApiTags('Guard Workforce')
@ApiBearerAuth()
@Controller('workforce')
export class WorkforceTrainingsController {
  constructor(private readonly workforceService: WorkforceService) {}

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
    summary: 'List All Guard Training & Certification Records Across Company',
  })
  @ApiQuery({ name: 'guardId', required: false })
  @ApiQuery({ name: 'status', required: false, enum: ['VALID', 'EXPIRED'] })
  @ApiQuery({ name: 'search', required: false })
  async listTrainings(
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
}
