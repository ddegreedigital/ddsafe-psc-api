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
import { IncidentsService } from '../services/incidents.service';
import {
  ReportIncidentDto,
  TriggerSosDto,
  DispatchBackupGuardDto,
  ResolveIncidentDto,
} from '../dto/incident.dto';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';

@ApiTags('Incidents & SOS')
@ApiBearerAuth()
@Controller('incidents')
export class IncidentsController {
  constructor(private readonly incidentsService: IncidentsService) {}

  @Post()
  @ApiOperation({
    summary: 'Report Security Incident (Step 12)',
    description:
      'Records a security incident against an estate (intruder, property damage, suspicious activity) and routes alerts to Estate Admin and Supreme Guard console.',
  })
  @ApiResponse({ status: 201, description: 'Incident recorded successfully' })
  async reportIncident(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: ReportIncidentDto,
  ) {
    const incident = await this.incidentsService.reportIncident(pscId, dto);
    return new ApiResponseDto(incident, 'Incident reported and routed to Supreme Guard operations');
  }

  @Post('sos')
  @ApiOperation({
    summary: 'Trigger Emergency Guard SOS Distress (Step 12)',
    description:
      'Triggers a high-priority SOS emergency alert from a guard on duty. Automatically broadcasts distress alert to Estate Admin and Supreme Guard console with location details.',
  })
  @ApiResponse({ status: 201, description: 'SOS triggered and emergency dispatch alerted' })
  async triggerSos(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: TriggerSosDto,
  ) {
    const sos = await this.incidentsService.triggerSos(pscId, dto);
    return new ApiResponseDto(sos, 'EMERGENCY SOS triggered. Operations console dispatched.');
  }

  @Get()
  @ApiOperation({
    summary: 'List Incidents & SOS Events',
    description: 'Retrieves security incident and SOS logs filtered by estate or distress status.',
  })
  @ApiQuery({ name: 'estateId', required: false })
  @ApiQuery({ name: 'isSos', required: false, type: Boolean })
  async listIncidents(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query('estateId') estateId?: string,
    @Query('isSos') isSos?: boolean,
  ) {
    const list = await this.incidentsService.listIncidents(pscId, estateId, isSos);
    return new ApiResponseDto(list, 'Incidents fetched successfully');
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get Incident Details & Full Action Audit History',
    description:
      'Retrieves the complete timeline of the incident from initial report/distress, through acknowledgement, backup dispatch, and final resolution.',
  })
  async getIncident(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') incidentId: string,
  ) {
    const incident = await this.incidentsService.findById(pscId, incidentId);
    return new ApiResponseDto(incident, 'Incident details and action history fetched');
  }

  @Patch(':id/acknowledge')
  @ApiOperation({
    summary: 'Acknowledge Incident (Supreme Guard)',
    description: 'Marks the incident as acknowledged by the Supreme Guard console.',
  })
  async acknowledge(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') incidentId: string,
  ) {
    const incident = await this.incidentsService.acknowledgeIncident(pscId, incidentId);
    return new ApiResponseDto(incident, 'Incident acknowledged by operations');
  }

  @Post(':id/dispatch')
  @ApiOperation({
    summary: 'Dispatch Backup Guard to Incident (Step 12)',
    description:
      'Assigns and dispatches an eligible backup security officer to respond to an active incident or SOS event.',
  })
  async dispatchBackup(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') incidentId: string,
    @Body() dto: DispatchBackupGuardDto,
  ) {
    const incident = await this.incidentsService.dispatchBackup(pscId, incidentId, dto);
    return new ApiResponseDto(incident, 'Backup guard dispatched to scene');
  }

  @Patch(':id/resolve')
  @ApiOperation({
    summary: 'Resolve Incident (Supreme Guard / Estate Admin)',
    description: 'Marks the incident as resolved and appends final investigation notes.',
  })
  async resolve(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') incidentId: string,
    @Body() dto: ResolveIncidentDto,
  ) {
    const incident = await this.incidentsService.resolveIncident(pscId, incidentId, dto);
    return new ApiResponseDto(incident, 'Incident successfully marked as resolved');
  }
}
