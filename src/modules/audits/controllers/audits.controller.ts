import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RequireScope } from '../../../common/decorators/scope.decorator';
import { UserRole } from '../../../common/enums/role.enum';
import { GrantScope } from '../../../common/enums/scope.enum';
import { AuditsService } from '../services/audits.service';
import {
  CreateSiteAuditDto,
  UpdateActionStatusDto,
} from '../dto/audit.dto';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';

@ApiTags('Site Audits')
@ApiBearerAuth()
@Controller('audits')
export class AuditsController {
  constructor(private readonly auditsService: AuditsService) {}

  @Post()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.INSPECTOR,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @RequireScope(GrantScope.PATROL)
  @ApiOperation({
    summary: 'Record Site Audit & Corrective Actions (Step 14)',
    description:
      'Records physical security inspection findings, compliance scores, photographic evidence, and assigns corrective action tickets with deadlines.',
  })
  @ApiResponse({ status: 201, description: 'Audit logged successfully' })
  async createAudit(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: CreateSiteAuditDto,
  ) {
    const audit = await this.auditsService.createAudit(pscId, dto);
    return new ApiResponseDto(audit, 'Site audit recorded and corrective actions dispatched');
  }

  @Get()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.INSPECTOR,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'List Site Audits',
    description: 'Retrieves all inspection audits for the PSC, optionally filtered by estate ID.',
  })
  @ApiQuery({ name: 'estateId', required: false })
  async listAudits(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query('estateId') estateId?: string,
  ) {
    const list = await this.auditsService.listAudits(pscId, estateId);
    return new ApiResponseDto(list, 'Site audits fetched successfully');
  }

  @Get(':id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.INSPECTOR,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Get Site Audit Details & Action Items' })
  async getAudit(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') auditId: string,
  ) {
    const audit = await this.auditsService.findById(pscId, auditId);
    return new ApiResponseDto(audit, 'Audit details fetched');
  }

  @Patch(':id/actions/:actionId')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.INSPECTOR,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Update Corrective Action Status (Step 14)',
    description: 'Marks an assigned corrective action as OPEN, IN_PROGRESS, or RESOLVED with notes.',
  })
  async updateAction(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') auditId: string,
    @Param('actionId') actionId: string,
    @Body() dto: UpdateActionStatusDto,
  ) {
    const audit = await this.auditsService.updateActionItem(pscId, auditId, actionId, dto);
    return new ApiResponseDto(audit, 'Corrective action item status updated');
  }
}
