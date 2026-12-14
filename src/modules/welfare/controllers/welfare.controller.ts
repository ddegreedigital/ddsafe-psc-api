import {
  Body,
  Controller,
  ForbiddenException,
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
  isScopedGuard,
  requireOwnGuardId,
} from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { UserRole } from '../../../common/enums/role.enum';
import {
  CreateMedicalIncidentDto,
  CreateWelfareComplaintDto,
  UpdateMedicalIncidentDto,
  UpdateWelfareComplaintDto,
} from '../dto/welfare.dto';
import { WelfareService } from '../services/welfare.service';

@ApiTags('Guard Welfare & Medicals')
@ApiBearerAuth()
@Controller('psc/welfare')
export class WelfareController {
  constructor(private readonly welfareService: WelfareService) {}

  @Get('summary')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Get guard welfare & medical dashboard summary' })
  async getSummary(@Query('pscId') pscId: string = 'psc-secureforce-001') {
    const summary = await this.welfareService.getSummary(pscId);
    return new ApiResponseDto(summary, 'Welfare summary fetched successfully');
  }

  @Get('medical-incidents')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiQuery({ name: 'guardId', required: false })
  @ApiQuery({ name: 'status', required: false })
  @ApiOperation({ summary: 'List guard medical & injury incidents' })
  async listMedicalIncidents(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query('guardId') guardId?: string,
    @Query('status') status?: string,
  ) {
    const items = await this.welfareService.listMedicalIncidents(pscId, {
      guardId,
      status,
    });
    return new ApiResponseDto(items, 'Medical incidents fetched successfully');
  }

  @Post('medical-incidents')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Record a guard medical or duty-injury case' })
  async createMedicalIncident(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: CreateMedicalIncidentDto,
  ) {
    const item = await this.welfareService.createMedicalIncident(pscId, dto);
    return new ApiResponseDto(item, 'Medical incident recorded successfully');
  }

  @Get('medical-incidents/:id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Get medical incident details' })
  async getMedicalIncident(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
  ) {
    const item = await this.welfareService.getMedicalIncident(pscId, id);
    return new ApiResponseDto(item, 'Medical incident fetched');
  }

  @Patch('medical-incidents/:id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Update medical treatment, HMO claim, or fitness status' })
  async updateMedicalIncident(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: UpdateMedicalIncidentDto,
  ) {
    const item = await this.welfareService.updateMedicalIncident(pscId, id, dto);
    return new ApiResponseDto(item, 'Medical incident updated successfully');
  }

  @Get('complaints')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.SUPREME_GUARD,
    UserRole.GUARD,
    UserRole.SUPER_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiQuery({ name: 'category', required: false })
  @ApiQuery({ name: 'status', required: false })
  @ApiOperation({ summary: 'List guard welfare complaints and grievances' })
  async listComplaints(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query('category') category?: string,
    @Query('status') status?: string,
  ) {
    const resolvedPscId =
      user?.principalType === 'PSC_USER' && user.pscId ? user.pscId : pscId;
    const guardScopeId = isScopedGuard(user)
      ? requireOwnGuardId(user)
      : undefined;
    const items = await this.welfareService.listComplaints(resolvedPscId, {
      category,
      status,
      guardId: guardScopeId,
    });
    return new ApiResponseDto(items, 'Welfare complaints fetched successfully');
  }

  @Post('complaints')
  @Roles(
    UserRole.GUARD,
    UserRole.SUPER_GUARD,
    UserRole.SUPREME_GUARD,
    UserRole.HR_MANAGER,
    UserRole.PSC_ADMIN,
    UserRole.PSC_SUPER_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Submit guard welfare complaint (supports anonymous whistleblowing)' })
  async createComplaint(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: CreateWelfareComplaintDto,
  ) {
    const resolvedPscId =
      user?.principalType === 'PSC_USER' && user.pscId ? user.pscId : pscId;
    if (isScopedGuard(user) && !dto.isAnonymous) {
      const ownGuardId = requireOwnGuardId(user);
      if (dto.guardId && dto.guardId !== ownGuardId) {
        throw new ForbiddenException(
          'Access denied: guards may only submit complaints under their own guardId',
        );
      }
      dto.guardId = ownGuardId;
    }
    const item = await this.welfareService.createComplaint(resolvedPscId, dto);
    return new ApiResponseDto(item, 'Welfare complaint submitted successfully');
  }

  @Get('complaints/:id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Get welfare complaint details' })
  async getComplaint(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
  ) {
    const item = await this.welfareService.getComplaint(pscId, id);
    return new ApiResponseDto(item, 'Welfare complaint fetched');
  }

  @Patch('complaints/:id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Assign, escalate, or resolve a welfare complaint' })
  async updateComplaint(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: UpdateWelfareComplaintDto,
  ) {
    const item = await this.welfareService.updateComplaint(pscId, id, dto);
    return new ApiResponseDto(item, 'Welfare complaint updated successfully');
  }
}
