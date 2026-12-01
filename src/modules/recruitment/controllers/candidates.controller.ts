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
  CreateCandidateDto,
  HireCandidateDto,
  MoveCandidateStageDto,
  QueryCandidateDto,
  UpdateCandidateDto,
} from '../dto/candidate.dto';
import { CandidatesService } from '../services/candidates.service';

@ApiTags('HR Recruitment Pipeline')
@ApiBearerAuth()
@Controller('psc/candidates')
export class CandidatesController {
  constructor(private readonly candidatesService: CandidatesService) {}

  @Get()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'List recruitment pipeline candidates with Kanban stage counts',
  })
  async listCandidates(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query() query: QueryCandidateDto,
  ) {
    const result = await this.candidatesService.listCandidates(pscId, query);
    return new ApiResponseDto(
      result.items,
      'Candidates fetched successfully',
      result.meta,
    );
  }

  @Post()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Create recruitment candidate' })
  async createCandidate(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: CreateCandidateDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const candidate = await this.candidatesService.createCandidate(
      pscId,
      dto,
      user?.email || 'hr@secureforce.ng',
    );
    return new ApiResponseDto(candidate, 'Candidate created successfully');
  }

  @Get(':id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Get candidate profile and stage history' })
  async getCandidate(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
  ) {
    const candidate = await this.candidatesService.findById(pscId, id);
    return new ApiResponseDto(candidate, 'Candidate profile fetched');
  }

  @Patch(':id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Update candidate vetting, interview, or documents' })
  async updateCandidate(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: UpdateCandidateDto,
  ) {
    const candidate = await this.candidatesService.updateCandidate(
      pscId,
      id,
      dto,
    );
    return new ApiResponseDto(candidate, 'Candidate updated successfully');
  }

  @Patch(':id/stage')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Transition candidate across recruitment stages' })
  async moveStage(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: MoveCandidateStageDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const candidate = await this.candidatesService.moveStage(
      pscId,
      id,
      dto,
      user?.email || 'hr@secureforce.ng',
    );
    return new ApiResponseDto(candidate, 'Candidate stage updated successfully');
  }

  @Post(':id/hire')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Hire candidate and convert to active PscGuard in Workforce Pool',
  })
  async hireCandidate(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: HireCandidateDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const result = await this.candidatesService.hireAndConvertToGuard(
      pscId,
      id,
      dto,
      user?.email || 'hr@secureforce.ng',
    );
    return new ApiResponseDto(
      result,
      'Candidate hired and converted to guard profile successfully',
    );
  }

  @Post(':id/convert-to-guard')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Alias for /hire — converts candidate into a PscGuard record',
  })
  async convertToGuard(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: HireCandidateDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.hireCandidate(pscId, id, dto, user);
  }
}
