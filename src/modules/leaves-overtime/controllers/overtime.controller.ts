import {
  Body,
  Controller,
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
} from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { UserRole } from '../../../common/enums/role.enum';
import {
  CreateOvertimeRequestDto,
  QueryOvertimeDto,
  ReviewOvertimeDto,
} from '../dto/overtime.dto';
import { OvertimeService } from '../services/overtime.service';

@ApiTags('Guard Overtime Logs')
@ApiBearerAuth()
@Controller('psc/overtime')
export class OvertimeController {
  constructor(private readonly overtimeService: OvertimeService) {}

  @Get()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.FINANCE_MANAGER,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'List guard overtime entries' })
  async listOvertime(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query() query: QueryOvertimeDto,
  ) {
    const items = await this.overtimeService.listOvertime(pscId, query);
    return new ApiResponseDto(items, 'Overtime entries fetched successfully');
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
  @ApiOperation({ summary: 'Submit guard overtime log/claim' })
  async createOvertime(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: CreateOvertimeRequestDto,
  ) {
    const item = await this.overtimeService.createOvertime(pscId, dto);
    return new ApiResponseDto(item, 'Overtime claim logged successfully');
  }

  @Get(':id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.FINANCE_MANAGER,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Get overtime entry details' })
  async getOvertime(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
  ) {
    const item = await this.overtimeService.findById(pscId, id);
    return new ApiResponseDto(item, 'Overtime entry fetched');
  }

  @Patch(':id/approve')
  @Roles(
    UserRole.HR_MANAGER,
    UserRole.FINANCE_MANAGER,
    UserRole.SUPREME_GUARD,
    UserRole.PSC_ADMIN,
    UserRole.PSC_SUPER_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Approve overtime claim for inclusion in next payroll run',
  })
  async approveOvertime(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: ReviewOvertimeDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const item = await this.overtimeService.approveOvertime(
      pscId,
      id,
      user?.id || 'system',
      dto ?? {},
    );
    return new ApiResponseDto(item, 'Overtime claim approved');
  }

  @Patch(':id/reject')
  @Roles(
    UserRole.HR_MANAGER,
    UserRole.FINANCE_MANAGER,
    UserRole.SUPREME_GUARD,
    UserRole.PSC_ADMIN,
    UserRole.PSC_SUPER_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Reject overtime claim' })
  async rejectOvertime(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: ReviewOvertimeDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const item = await this.overtimeService.rejectOvertime(
      pscId,
      id,
      user?.id || 'system',
      dto ?? {},
    );
    return new ApiResponseDto(item, 'Overtime claim rejected');
  }
}
