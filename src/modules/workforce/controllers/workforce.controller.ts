import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { WorkforceService } from '../services/workforce.service';
import { CreateGuardDto } from '../dto/create-guard.dto';
import { GuardSelfOnboardDto } from '../dto/guard-self-onboard.dto';
import { IssueEquipmentDto, ReturnEquipmentDto } from '../dto/record-equipment.dto';
import { RecordTrainingDto } from '../dto/record-training.dto';
import { RecordScorecardDto } from '../dto/record-scorecard.dto';
import { QueryGuardDto } from '../dto/query-guard.dto';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';

@ApiTags('Guard Workforce')
@ApiBearerAuth()
@Controller('workforce/guards')
export class WorkforceController {
  constructor(private readonly workforceService: WorkforceService) {}

  @Post()
  @ApiOperation({
    summary: 'Create Guard Profile (PSC Super-Admin)',
    description:
      'Creates a new guard profile in the PSC workforce pool, validates licences, and computes deployment eligibility.',
  })
  @ApiResponse({ status: 201, description: 'Guard created successfully' })
  async createGuard(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: CreateGuardDto,
  ) {
    const guard = await this.workforceService.createGuard(pscId, dto);
    return new ApiResponseDto(guard, 'Guard profile created in workforce pool');
  }

  @Post('self-onboard')
  @ApiOperation({
    summary: 'Guard Self-Onboarding',
    description:
      'Allows a guard to submit onboarding details using an invitation code issued by the PSC Super-Admin.',
  })
  @ApiResponse({ status: 201, description: 'Self-onboarding submitted successfully' })
  async selfOnboard(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: GuardSelfOnboardDto,
  ) {
    const guard = await this.workforceService.selfOnboard(pscId, dto);
    return new ApiResponseDto(guard, 'Guard self-onboarding submitted for vetting');
  }

  @Get()
  @ApiOperation({
    summary: 'List Guards in Workforce Pool',
    description:
      'Fetches paginated workforce pool with filters for deployment eligibility, employment status, vetting, or search keywords.',
  })
  async listGuards(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query() query: QueryGuardDto,
  ) {
    const result = await this.workforceService.listGuards(pscId, query);
    return new ApiResponseDto(result.guards, 'Guards fetched successfully', {
      total: result.total,
      page: result.page,
      limit: result.limit,
    });
  }

  @Get('ineligible')
  @ApiOperation({
    summary: 'Get Ineligible Guards Compliance Report',
    description:
      'Returns all guards in the workforce pool currently blocked from deployment due to missing/expired licences or pending vetting.',
  })
  async getIneligibleReport(@Query('pscId') pscId: string = 'psc-secureforce-001') {
    const ineligible = await this.workforceService.getIneligibleGuardsReport(pscId);
    return new ApiResponseDto(
      ineligible,
      'Ineligible guards compliance report generated',
      { count: ineligible.length },
    );
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get Guard Profile Details',
    description:
      'Retrieves complete guard profile including licence, guarantor, trainings, equipment, deployment history, scorecards, and payroll.',
  })
  async getGuard(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') guardId: string,
  ) {
    const guard = await this.workforceService.findById(pscId, guardId);
    return new ApiResponseDto(guard, 'Guard profile fetched');
  }

  @Post(':id/equipment')
  @ApiOperation({
    summary: 'Issue Equipment to Guard',
    description: 'Records issuance of security equipment (walkie-talkie, baton, uniform, etc.) to a guard.',
  })
  async issueEquipment(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') guardId: string,
    @Body() dto: IssueEquipmentDto,
  ) {
    const guard = await this.workforceService.issueEquipment(pscId, guardId, dto);
    return new ApiResponseDto(guard, 'Equipment issued to guard successfully');
  }

  @Patch(':id/equipment/:equipmentId')
  @ApiOperation({
    summary: 'Record Equipment Return',
    description: 'Marks equipment as returned, damaged, or lost with condition notes.',
  })
  async returnEquipment(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') guardId: string,
    @Param('equipmentId') equipmentId: string,
    @Body() dto: ReturnEquipmentDto,
  ) {
    const guard = await this.workforceService.returnEquipment(pscId, guardId, equipmentId, dto);
    return new ApiResponseDto(guard, 'Equipment return status updated');
  }

  @Post(':id/trainings')
  @ApiOperation({
    summary: 'Add Training & Certification Record',
    description: 'Records completed security trainings and certifications for a guard.',
  })
  async addTraining(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') guardId: string,
    @Body() dto: RecordTrainingDto,
  ) {
    const guard = await this.workforceService.addTraining(pscId, guardId, dto);
    return new ApiResponseDto(guard, 'Training record added to guard profile');
  }

  @Post(':id/scorecards')
  @ApiOperation({
    summary: 'Record Guard Performance Scorecard',
    description:
      'Adds a periodic performance evaluation (attendance compliance, incident handling, rating 1-5).',
  })
  async addScorecard(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') guardId: string,
    @Body() dto: RecordScorecardDto,
  ) {
    const guard = await this.workforceService.addScorecard(pscId, guardId, dto);
    return new ApiResponseDto(guard, 'Scorecard review added successfully');
  }
}
