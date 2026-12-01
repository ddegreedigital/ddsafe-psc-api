import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../common/decorators/roles.decorator';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { UserRole } from '../../../common/enums/role.enum';
import { AccessResult } from '../../access-audit/interfaces/access-audit.interface';
import { AccessAuditService } from '../../access-audit/services/access-audit.service';

@ApiTags('NDPA 2023 Data Protection Compliance')
@ApiBearerAuth()
@Controller('psc/ndpa-access-log')
export class NdpaAccessLogController {
  constructor(private readonly accessAuditService: AccessAuditService) {}

  @Get()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiQuery({ name: 'estateId', required: false })
  @ApiQuery({ name: 'accessResult', required: false, enum: ['ALLOWED', 'DENIED'] })
  @ApiQuery({ name: 'resourceRequested', required: false })
  @ApiQuery({ name: 'performedBy', required: false })
  @ApiQuery({ name: 'from', required: false })
  @ApiQuery({ name: 'to', required: false })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiOperation({
    summary:
      'PSC-wide paginated NDPA access audit log across all authorized estates',
  })
  async listAccessLogs(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query('estateId') estateId?: string,
    @Query('accessResult') accessResult?: AccessResult,
    @Query('resourceRequested') resourceRequested?: string,
    @Query('performedBy') performedBy?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const result = await this.accessAuditService.listAuditLogsForPsc(pscId, {
      estateId,
      accessResult,
      resourceRequested,
      performedBy,
      from,
      to,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 25,
    });
    return new ApiResponseDto(
      result.items,
      'PSC-wide NDPA access logs fetched successfully',
      result.meta,
    );
  }
}
