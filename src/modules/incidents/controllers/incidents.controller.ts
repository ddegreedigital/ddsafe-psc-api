import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  GoneException,
  Optional,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  CurrentUserPayload,
  isScopedGuard,
  requireOwnGuardId,
} from '../../../common/decorators/current-user.decorator';
import { RequireAuth } from '../../../common/decorators/public.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RequireScope } from '../../../common/decorators/scope.decorator';
import { UserRole } from '../../../common/enums/role.enum';
import { GrantScope } from '../../../common/enums/scope.enum';
import { RolesGuard } from '../../../common/guards/roles.guard';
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
@RequireAuth()
@UseGuards(RolesGuard)
@Controller('incidents')
export class IncidentsController {
  constructor(
    private readonly incidentsService: IncidentsService,
    @Optional() private readonly configService?: ConfigService,
  ) {}

  private resolvePscId(
    user?: CurrentUserPayload,
    queryPscId?: string,
  ): string {
    if (user?.principalType === 'PSC_USER' && user.pscId) {
      return user.pscId;
    }
    return queryPscId || 'psc-secureforce-001';
  }

  @Post()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.SUPER_GUARD,
    UserRole.GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @RequireScope(GrantScope.INCIDENTS)
  @ApiOperation({
    summary: 'Report Security Incident (Step 12)',
    description:
      'Records a security incident against an estate (intruder, property damage, suspicious activity) and routes alerts to Estate Admin and Supreme Guard console.',
  })
  @ApiResponse({ status: 201, description: 'Incident recorded successfully' })
  async reportIncident(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string | undefined,
    @Body() dto: ReportIncidentDto,
  ) {
    if (isScopedGuard(user)) {
      const ownGuardId = requireOwnGuardId(user);
      if (dto.reportedByGuardId && dto.reportedByGuardId !== ownGuardId) {
        throw new ForbiddenException(
          'Access denied: guards may only report incidents under their own guardId',
        );
      }
      dto.reportedByGuardId = ownGuardId;
    }
    const incident = await this.incidentsService.reportIncident(
      this.resolvePscId(user, pscId),
      dto,
      user?.email,
    );
    return new ApiResponseDto(incident, 'Incident reported and routed to Supreme Guard operations');
  }

  @Post('sos')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.SUPER_GUARD,
    UserRole.GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @RequireScope(GrantScope.SOS_LOCATION)
  @ApiOperation({
    deprecated: true,
    summary: 'Trigger Emergency Guard SOS Distress (Deprecated — Use Estate API)',
    description:
      'Deprecated: Guards must raise SOS via the Estate API (POST /_dds8/v1/sos/guard). Gated by LEGACY_PSC_SOS_ENABLED.',
  })
  @ApiResponse({ status: 201, description: 'SOS triggered and emergency dispatch alerted' })
  async triggerSos(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string | undefined,
    @Body() dto: TriggerSosDto,
  ) {
    const legacyFlag = this.configService?.get<string>('LEGACY_PSC_SOS_ENABLED');
    const nodeEnv = this.configService?.get<string>('NODE_ENV');
    if (
      legacyFlag === 'false' ||
      (nodeEnv === 'production' && legacyFlag !== 'true')
    ) {
      throw new GoneException(
        'Direct PSC SOS creation is deprecated. Guards must raise SOS via the Estate API (POST /_dds8/v1/sos/guard).',
      );
    }

    const sos = await this.incidentsService.triggerSos(
      this.resolvePscId(user, pscId),
      dto,
    );
    return new ApiResponseDto(sos, 'EMERGENCY SOS triggered. Operations console dispatched.');
  }

  @Get()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.SUPER_GUARD,
    UserRole.GUARD,
  )
  @ApiOperation({
    summary: 'List Incidents & SOS Events',
    description: 'Retrieves security incident and SOS logs filtered by estate or distress status.',
  })
  @ApiQuery({ name: 'estateId', required: false })
  @ApiQuery({ name: 'isSos', required: false, type: Boolean })
  async listIncidents(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId?: string,
    @Query('estateId') estateId?: string,
    @Query('isSos') isSos?: boolean,
  ) {
    const guardScopeId = isScopedGuard(user)
      ? requireOwnGuardId(user)
      : undefined;
    const list = await this.incidentsService.listIncidents(
      this.resolvePscId(user, pscId),
      estateId,
      isSos,
      guardScopeId,
    );
    return new ApiResponseDto(list, 'Incidents fetched successfully');
  }

  @Get(':id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.SUPER_GUARD,
  )
  @ApiOperation({
    summary: 'Get Incident Details & Full Action Audit History',
    description:
      'Retrieves the complete timeline of the incident from initial report/distress, through acknowledgement, backup dispatch, and final resolution.',
  })
  async getIncident(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string | undefined,
    @Param('id') incidentId: string,
  ) {
    const incident = await this.incidentsService.findById(
      this.resolvePscId(user, pscId),
      incidentId,
    );
    return new ApiResponseDto(incident, 'Incident details and action history fetched');
  }

  @Patch(':id/acknowledge')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
  )
  @ApiOperation({
    summary: 'Acknowledge Incident (Supreme Guard)',
    description: 'Marks the incident as acknowledged by the Supreme Guard console.',
  })
  async acknowledge(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string | undefined,
    @Param('id') incidentId: string,
  ) {
    const incident = await this.incidentsService.acknowledgeIncident(
      this.resolvePscId(user, pscId),
      incidentId,
      user?.email,
    );
    return new ApiResponseDto(incident, 'Incident acknowledged by operations');
  }

  @Post(':id/dispatch')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
  )
  @ApiOperation({
    summary: 'Dispatch Backup Guard to Incident (Step 12)',
    description:
      'Assigns and dispatches an eligible backup security officer to respond to an active incident or SOS event.',
  })
  async dispatchBackup(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string | undefined,
    @Param('id') incidentId: string,
    @Body() dto: DispatchBackupGuardDto,
  ) {
    const incident = await this.incidentsService.dispatchBackup(
      this.resolvePscId(user, pscId),
      incidentId,
      dto,
      user?.email,
    );
    return new ApiResponseDto(incident, 'Backup guard dispatched to scene');
  }

  @Patch(':id/resolve')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
  )
  @ApiOperation({
    summary: 'Resolve Incident (Supreme Guard / Estate Admin)',
    description: 'Marks the incident as resolved and appends final investigation notes.',
  })
  async resolve(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string | undefined,
    @Param('id') incidentId: string,
    @Body() dto: ResolveIncidentDto,
  ) {
    const incident = await this.incidentsService.resolveIncident(
      this.resolvePscId(user, pscId),
      incidentId,
      dto,
      user?.email,
    );
    return new ApiResponseDto(incident, 'Incident successfully marked as resolved');
  }
}
