import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  CurrentUserPayload,
} from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { UserRole } from '../../../common/enums/role.enum';
import { PatchSlaPolicyDto, UpsertSlaPolicyDto } from '../dto/sla.dto';
import { SlaService } from '../services/sla.service';

@ApiTags('SLA Policies & Compliance')
@ApiBearerAuth()
@Controller('psc/sla')
export class SlaController {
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
  @ApiOperation({
    summary: 'List standalone SLA policies across contracts (auto-hydrated)',
  })
  async listPolicies(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId?: string,
    @Query('estateId') estateId?: string,
  ) {
    const policies = await this.slaService.listPolicies({
      pscId:
        user?.principalType === 'ESTATE_ADMIN'
          ? undefined
          : pscId || user?.pscId || 'psc-secureforce-001',
      estateId:
        user?.principalType === 'ESTATE_ADMIN' ? user.estateId : estateId,
    });
    return new ApiResponseDto(policies, 'SLA policies fetched successfully');
  }

  @Get(':contractId')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.INSPECTOR,
    UserRole.ESTATE_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Get contract SLA targets and live compliance snapshot',
  })
  async getPolicyForContract(
    @CurrentUser() user: CurrentUserPayload,
    @Param('contractId') contractId: string,
    @Query('pscId') pscId?: string,
  ) {
    const result = await this.slaService.getPolicyForContract({
      contractId,
      pscId:
        user?.principalType === 'ESTATE_ADMIN'
          ? undefined
          : pscId || user?.pscId || 'psc-secureforce-001',
      estateId:
        user?.principalType === 'ESTATE_ADMIN' ? user.estateId : undefined,
    });
    return new ApiResponseDto(result, 'Contract SLA policy fetched');
  }

  @Put(':contractId')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary:
      'Update contract SLA policy and sync PscContract.serviceLevelAgreements',
  })
  async upsertPolicy(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('contractId') contractId: string,
    @Body() dto: UpsertSlaPolicyDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const updated = await this.slaService.upsertPolicyByContract(
      pscId,
      contractId,
      dto,
      user?.id || 'system',
    );
    return new ApiResponseDto(updated, 'SLA policy updated and synced');
  }

  @Patch(':id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Partially update SLA policy by ID' })
  async patchPolicy(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: PatchSlaPolicyDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const updated = await this.slaService.patchPolicyById(
      pscId,
      id,
      dto,
      user?.id || 'system',
    );
    return new ApiResponseDto(updated, 'SLA policy updated successfully');
  }
}
