import {
  All,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiExcludeController,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentUser,
  CurrentUserPayload,
} from '../../../common/decorators/current-user.decorator';
import { RequireAuth } from '../../../common/decorators/public.decorator';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { AccessResult } from '../interfaces/access-audit.interface';
import { AccessAuditService } from '../services/access-audit.service';

@ApiTags('PSC Access Management')
@ApiBearerAuth()
@RequireAuth()
@Controller('estates/:estateId/audit-trail')
export class AccessAuditController {
  constructor(private readonly accessAuditService: AccessAuditService) {}

  @Get()
  @ApiOperation({
    summary: 'Get Access Audit Trail (Estate Admin or Scoped PSC - Step 18)',
    description:
      'Estate Admin reviews all successful and denied PSC access attempts for their estate; PSC users see only entries belonging to their own PSC.',
  })
  @ApiQuery({
    name: 'accessResult',
    required: false,
    enum: ['ALLOWED', 'DENIED'],
  })
  async getAuditTrail(
    @Param('estateId') estateId: string,
    @CurrentUser() user: CurrentUserPayload,
    @Query('accessResult') accessResult?: AccessResult,
  ) {
    if (user.principalType === 'ESTATE_ADMIN' && user.estateId !== estateId) {
      throw new ForbiddenException(
        'Access denied: Cannot inspect audit trail for another estate',
      );
    }

    const logs = await this.accessAuditService.listAuditLogsForEstate(
      estateId,
      accessResult,
    );

    const visibleLogs =
      user.principalType === 'PSC_USER'
        ? logs.filter((log) => log.pscId === user.pscId)
        : logs;

    return new ApiResponseDto(
      visibleLogs,
      'Access audit trail fetched successfully',
      {
        count: visibleLogs.length,
      },
    );
  }
}

@ApiExcludeController()
@RequireAuth()
@Controller()
export class ProhibitedResourcesController {
  @All([
    'wallet',
    'wallet/*path',
    'levies',
    'levies/*path',
    'community',
    'community/*path',
    'kyc',
    'kyc/*path',
    'estates/:estateId/wallet',
    'estates/:estateId/wallet/*path',
    'estates/:estateId/levies',
    'estates/:estateId/levies/*path',
    'estates/:estateId/community',
    'estates/:estateId/community/*path',
    'estates/:estateId/kyc',
    'estates/:estateId/kyc/*path',
  ])
  handleProhibitedAccess(): never {
    throw new ForbiddenException(
      'Access forbidden: PSC access is strictly prohibited from resident financial, community, and full KYC records.',
    );
  }
}
