import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AccessAuditService } from '../services/access-audit.service';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { AccessResult } from '../interfaces/access-audit.interface';

@ApiTags('PSC Access Management')
@ApiBearerAuth()
@Controller('estates/:estateId/audit-trail')
export class AccessAuditController {
  constructor(private readonly accessAuditService: AccessAuditService) {}

  @Get()
  @ApiOperation({
    summary: 'Get Access Audit Trail (Estate Admin - Step 18)',
    description:
      'Estate Admin reviews successful and denied PSC access attempts for their estate, including timestamp, user, resource, and denial reasons.',
  })
  @ApiQuery({ name: 'accessResult', required: false, enum: ['ALLOWED', 'DENIED'] })
  async getAuditTrail(
    @Param('estateId') estateId: string,
    @Query('accessResult') accessResult?: AccessResult,
  ) {
    const logs = await this.accessAuditService.listAuditLogsForEstate(estateId, accessResult);
    return new ApiResponseDto(logs, 'Access audit trail fetched successfully', {
      count: logs.length,
    });
  }
}
