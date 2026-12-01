import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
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
import {
  CreateNdpaBreachDto,
  UpdateNdpaBreachDto,
  UpdateNdpaChecklistItemDto,
  UpsertNdpaRetentionDto,
} from '../dto/ndpa.dto';
import { NdpaService } from '../services/ndpa.service';

@ApiTags('NDPA 2023 Data Protection Compliance')
@ApiBearerAuth()
@Controller('psc/ndpa')
export class NdpaController {
  constructor(private readonly ndpaService: NdpaService) {}

  @Get('checklist')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.INSPECTOR,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Get NDPA 2023 compliance checklist and readiness % score',
  })
  async getChecklist(@Query('pscId') pscId: string = 'psc-secureforce-001') {
    const result = await this.ndpaService.getChecklist(pscId);
    return new ApiResponseDto(
      result.items,
      'NDPA 2023 checklist fetched successfully',
      result.summary,
    );
  }

  @Patch('checklist/:itemKey')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Update NDPA 2023 control status and evidence' })
  async updateChecklistItem(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('itemKey') itemKey: string,
    @Body() dto: UpdateNdpaChecklistItemDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const updated = await this.ndpaService.updateChecklistItem(
      pscId,
      itemKey,
      dto,
      user?.id || 'system',
    );
    return new ApiResponseDto(updated, 'NDPA checklist item updated');
  }

  @Get('retention')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.ESTATE_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'List estate data retention decisions' })
  async listRetentions(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId?: string,
    @Query('estateId') estateId?: string,
  ) {
    const list = await this.ndpaService.listRetentions({
      pscId:
        user?.principalType === 'ESTATE_ADMIN'
          ? undefined
          : pscId || user?.pscId || 'psc-secureforce-001',
      estateId:
        user?.principalType === 'ESTATE_ADMIN' ? user.estateId : estateId,
    });
    return new ApiResponseDto(list, 'NDPA retention decisions fetched');
  }

  @Get('retention/:estateId')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.ESTATE_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Get NDPA retention decision for an estate' })
  async getRetention(
    @CurrentUser() user: CurrentUserPayload,
    @Param('estateId') estateId: string,
    @Query('pscId') pscId?: string,
  ) {
    const decision = await this.ndpaService.getRetentionForEstate({
      pscId:
        user?.principalType === 'ESTATE_ADMIN'
          ? undefined
          : pscId || user?.pscId || 'psc-secureforce-001',
      estateId,
    });
    return new ApiResponseDto(decision, 'NDPA retention decision fetched');
  }

  @Put('retention/:estateId')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Set or update per-estate retention and post-termination policy',
  })
  async upsertRetention(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('estateId') estateId: string,
    @Body() dto: UpsertNdpaRetentionDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const decision = await this.ndpaService.upsertRetention(
      pscId,
      estateId,
      dto,
      user?.id || 'system',
    );
    return new ApiResponseDto(decision, 'NDPA retention policy saved');
  }

  @Get('breaches')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'List NDPA personal data breaches with 72-hour NDPC countdown',
  })
  async listBreaches(@Query('pscId') pscId: string = 'psc-secureforce-001') {
    const items = await this.ndpaService.listBreaches(pscId);
    return new ApiResponseDto(items, 'NDPA breach register fetched');
  }

  @Post('breaches')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Log a personal data breach and start 72-hour NDPC reporting clock',
  })
  async createBreach(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: CreateNdpaBreachDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const item = await this.ndpaService.createBreach(
      pscId,
      dto,
      user?.id || 'system',
    );
    return new ApiResponseDto(item, 'NDPA breach incident logged');
  }

  @Get('breaches/:id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Get NDPA breach incident detail' })
  async getBreach(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
  ) {
    const item = await this.ndpaService.getBreachById(pscId, id);
    return new ApiResponseDto(item, 'NDPA breach incident fetched');
  }

  @Patch('breaches/:id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Update NDPA breach containment or NDPC submission ref' })
  async updateBreach(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: UpdateNdpaBreachDto,
  ) {
    const item = await this.ndpaService.updateBreach(pscId, id, dto);
    return new ApiResponseDto(item, 'NDPA breach incident updated');
  }
}
