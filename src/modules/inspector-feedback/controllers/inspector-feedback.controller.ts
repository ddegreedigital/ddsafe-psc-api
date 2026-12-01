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
import {
  CreateInspectorFeedbackDto,
  UpdateInspectorFeedbackDto,
} from '../dto/inspector-feedback.dto';
import { InspectorFeedbackService } from '../services/inspector-feedback.service';

@ApiTags('Field Inspector Feedback')
@ApiBearerAuth()
@Controller('psc/inspector-feedback')
export class InspectorFeedbackController {
  constructor(private readonly service: InspectorFeedbackService) {}

  @Get()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.INSPECTOR,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiQuery({ name: 'estateId', required: false })
  @ApiQuery({ name: 'siteId', required: false })
  @ApiQuery({ name: 'inspectorId', required: false })
  @ApiQuery({ name: 'guardId', required: false })
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'requiresFollowUp', required: false })
  @ApiQuery({ name: 'from', required: false })
  @ApiQuery({ name: 'to', required: false })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiOperation({ summary: 'List field inspector feedback reports' })
  async list(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query('estateId') estateId?: string,
    @Query('siteId') siteId?: string,
    @Query('inspectorId') inspectorId?: string,
    @Query('guardId') guardId?: string,
    @Query('status') status?: string,
    @Query('requiresFollowUp') requiresFollowUp?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const result = await this.service.list(pscId, {
      estateId,
      siteId,
      inspectorId,
      guardId,
      status,
      requiresFollowUp:
        requiresFollowUp !== undefined
          ? requiresFollowUp === 'true'
          : undefined,
      from,
      to,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
    });
    return new ApiResponseDto(
      result.items,
      'Inspector feedback fetched successfully',
      result.meta,
    );
  }

  @Post()
  @Roles(
    UserRole.INSPECTOR,
    UserRole.SUPREME_GUARD,
    UserRole.PSC_ADMIN,
    UserRole.PSC_SUPER_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Submit field inspection feedback report' })
  async create(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: CreateInspectorFeedbackDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const created = await this.service.create(
      pscId,
      dto,
      user?.id || 'inspector',
      user?.email || 'Field Inspector',
    );
    return new ApiResponseDto(
      created,
      'Inspector feedback submitted successfully',
    );
  }

  @Get(':id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.INSPECTOR,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Get single inspector feedback report' })
  async findOne(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
  ) {
    const item = await this.service.findById(pscId, id);
    return new ApiResponseDto(item, 'Inspector feedback fetched');
  }

  @Patch(':id')
  @Roles(
    UserRole.SUPREME_GUARD,
    UserRole.PSC_ADMIN,
    UserRole.PSC_SUPER_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Acknowledge, add management remarks, or close inspection follow-up',
  })
  async update(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: UpdateInspectorFeedbackDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const updated = await this.service.update(
      pscId,
      id,
      dto,
      user?.id || 'system',
    );
    return new ApiResponseDto(updated, 'Inspector feedback updated');
  }
}
