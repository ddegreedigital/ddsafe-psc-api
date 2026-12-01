import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  CurrentUserPayload,
} from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { UserRole } from '../../../common/enums/role.enum';
import { CreateSlaBreachDto, UpdateSlaBreachDto } from '../dto/sla.dto';
import { SlaService } from '../services/sla.service';

@ApiTags('SLA Policies & Compliance')
@ApiBearerAuth()
@Controller('psc/sla-breaches')
export class SlaBreachesController {
  constructor(private readonly slaService: SlaService) {}

  @Get()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.INSPECTOR,
    UserRole.ESTATE_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiQuery({ name: 'estateId', required: false })
  @ApiQuery({ name: 'contractId', required: false })
  @ApiQuery({ name: 'metricType', required: false })
  @ApiQuery({ name: 'severity', required: false })
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'from', required: false })
  @ApiQuery({ name: 'to', required: false })
  @ApiOperation({ summary: 'List SLA breaches with filters' })
  async listBreaches(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId?: string,
    @Query('estateId') estateId?: string,
    @Query('contractId') contractId?: string,
    @Query('metricType') metricType?: string,
    @Query('severity') severity?: string,
    @Query('status') status?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const items = await this.slaService.listBreaches({
      pscId:
        user?.principalType === 'ESTATE_ADMIN'
          ? undefined
          : pscId || user?.pscId || 'psc-secureforce-001',
      estateId:
        user?.principalType === 'ESTATE_ADMIN' ? user.estateId : estateId,
      contractId,
      metricType,
      severity,
      status,
      from,
      to,
    });
    return new ApiResponseDto(items, 'SLA breaches fetched successfully');
  }

  @Post()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.INSPECTOR,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Log an SLA breach manually' })
  async logBreach(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: CreateSlaBreachDto,
  ) {
    const breach = await this.slaService.logBreach(pscId, dto);
    return new ApiResponseDto(breach, 'SLA breach logged successfully');
  }

  @Post('evaluate')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary:
      'Evaluate active contracts against audit/incident metrics to auto-flag SLA breaches',
  })
  async evaluateBreaches(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
  ) {
    const result = await this.slaService.evaluateBreaches(pscId);
    return new ApiResponseDto(result, 'SLA breach evaluation completed');
  }

  @Get(':id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.INSPECTOR,
    UserRole.ESTATE_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Get SLA breach detail' })
  async getBreach(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id') id: string,
    @Query('pscId') pscId?: string,
  ) {
    const breach = await this.slaService.getBreachById({
      id,
      pscId:
        user?.principalType === 'ESTATE_ADMIN'
          ? undefined
          : pscId || user?.pscId || 'psc-secureforce-001',
      estateId:
        user?.principalType === 'ESTATE_ADMIN' ? user.estateId : undefined,
    });
    return new ApiResponseDto(breach, 'SLA breach fetched');
  }

  @Patch(':id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Update SLA breach root cause, corrective action, waiver, or status',
  })
  async updateBreach(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: UpdateSlaBreachDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const updated = await this.slaService.updateBreach(
      pscId,
      id,
      dto,
      user?.id || 'system',
    );
    return new ApiResponseDto(updated, 'SLA breach updated successfully');
  }
}
