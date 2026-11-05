import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { Incident, IncidentActionLog } from '../interfaces/incident.interface';
import {
  ReportIncidentDto,
  TriggerSosDto,
  DispatchBackupGuardDto,
  ResolveIncidentDto,
} from '../dto/incident.dto';
import { WorkforceService } from '../../workforce/services/workforce.service';
import { IncidentStatus } from '../../../common/enums/status.enum';
import { GRANTS_PORT, IGrantsPort } from '../../grants/interfaces/grants-port.interface';

@Injectable()
export class IncidentsService {
  private incidents: Map<string, Incident> = new Map();

  constructor(
    private readonly workforceService: WorkforceService,
    @Inject(GRANTS_PORT) private readonly grantsPort: IGrantsPort,
    @Optional() private readonly prisma?: PrismaService,
  ) {
    // Seed sample incident for OderaSafe Estate
    const defaultPscId = 'psc-secureforce-001';
    const seedIncident: Incident = {
      id: 'inc-001',
      pscId: defaultPscId,
      estateId: 'estate-oderasafe',
      siteId: 'site-oderasafe-main',
      isSos: false,
      title: 'Suspicious vehicle at North Gate',
      description: 'Vehicle parked with engine idling for 30 minutes without clearance.',
      severity: 'MEDIUM',
      status: IncidentStatus.REPORTED,
      locationDescription: 'North Gate Perimeter',
      evidencePhotos: ['https://cdn.ddsafe.ng/incidents/inc-001-car.jpg'],
      reportedByGuardId: 'guard-001',
      reportedByGuardName: 'Emeka Okafor',
      actionHistory: [
        {
          id: 'act-01',
          action: 'INCIDENT_REPORTED',
          performedBy: 'Emeka Okafor (Guard)',
          notes: 'Report logged from mobile patrol handheld',
          timestamp: new Date(Date.now() - 60 * 60 * 1000),
        },
      ],
      createdAt: new Date(Date.now() - 60 * 60 * 1000),
      updatedAt: new Date(Date.now() - 60 * 60 * 1000),
    };

    this.incidents.set(seedIncident.id, seedIncident);
  }

  async reportIncident(
    pscId: string,
    dto: ReportIncidentDto,
    reportedBy: string = 'guard-001',
  ): Promise<Incident> {
    let guardName = 'On-Duty Guard';
    if (dto.reportedByGuardId) {
      try {
        const guard = await this.workforceService.findById(pscId, dto.reportedByGuardId);
        guardName = `${guard.firstName} ${guard.lastName}`;
      } catch {
        // Fallback if external or hub-reported guard
      }
    }

    const id = `inc-${Date.now()}`;
    const initialAction: IncidentActionLog = {
      id: `act-${Date.now()}-1`,
      action: 'INCIDENT_REPORTED',
      performedBy: guardName,
      notes: dto.description,
      timestamp: new Date(),
    };

    const incident: Incident = {
      id,
      pscId,
      estateId: dto.estateId,
      siteId: dto.siteId,
      isSos: false,
      title: dto.title,
      description: dto.description,
      severity: dto.severity,
      status: IncidentStatus.REPORTED,
      locationDescription: dto.locationDescription,
      gpsCoordinates: dto.gpsCoordinates,
      evidencePhotos: dto.evidencePhotos || [],
      reportedByGuardId: dto.reportedByGuardId,
      reportedByGuardName: guardName,
      actionHistory: [initialAction],
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.incidents.set(id, incident);
    return incident;
  }

  async triggerSos(pscId: string, dto: TriggerSosDto): Promise<Incident> {
    const guard = await this.workforceService.findById(pscId, dto.guardId);
    const guardName = `${guard.firstName} ${guard.lastName}`;

    const id = `sos-${Date.now()}`;
    const initialAction: IncidentActionLog = {
      id: `act-${Date.now()}-1`,
      action: 'SOS_TRIGGERED',
      performedBy: `${guardName} (${guard.employeeReferenceNumber})`,
      notes: dto.distressNotes || 'Immediate physical distress button pressed',
      timestamp: new Date(),
    };

    const sosIncident: Incident = {
      id,
      pscId,
      estateId: dto.estateId,
      isSos: true,
      title: `EMERGENCY SOS: Guard ${guardName} in distress`,
      description: dto.distressNotes || 'Guard activated SOS distress trigger.',
      severity: 'CRITICAL',
      status: IncidentStatus.REPORTED,
      locationDescription: dto.locationDescription,
      gpsCoordinates: dto.gpsCoordinates,
      evidencePhotos: [],
      reportedByGuardId: dto.guardId,
      reportedByGuardName: guardName,
      actionHistory: [initialAction],
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.incidents.set(id, sosIncident);
    return sosIncident;
  }

  async acknowledgeIncident(
    pscId: string,
    incidentId: string,
    performedBy: string = 'supreme.guard@secureforce.ng',
  ): Promise<Incident> {
    const incident = await this.findById(pscId, incidentId);

    incident.status = IncidentStatus.ACKNOWLEDGED;
    incident.actionHistory.push({
      id: `act-${Date.now()}`,
      action: 'INCIDENT_ACKNOWLEDGED',
      performedBy,
      notes: 'Supreme Guard console acknowledged event for coordination',
      timestamp: new Date(),
    });

    incident.updatedAt = new Date();
    this.incidents.set(incidentId, incident);
    return incident;
  }

  async dispatchBackup(
    pscId: string,
    incidentId: string,
    dto: DispatchBackupGuardDto,
    dispatcher: string = 'supreme.guard@secureforce.ng',
  ): Promise<Incident> {
    const incident = await this.findById(pscId, incidentId);
    const backupGuard = await this.workforceService.findById(pscId, dto.backupGuardId);

    if (!backupGuard.isEligibleForDeployment) {
      throw new BadRequestException(
        `Selected backup guard ${backupGuard.firstName} ${backupGuard.lastName} is not eligible for deployment: ${backupGuard.ineligibilityReasons.join('; ')}`,
      );
    }

    const guardName = `${backupGuard.firstName} ${backupGuard.lastName}`;
    incident.status = IncidentStatus.DISPATCHED;
    incident.dispatchedBackupGuardId = dto.backupGuardId;
    incident.dispatchedBackupGuardName = guardName;

    incident.actionHistory.push({
      id: `act-${Date.now()}`,
      action: 'BACKUP_DISPATCHED',
      performedBy: dispatcher,
      notes: `Dispatched ${guardName}. Notes: ${dto.dispatchNotes || 'Immediate backup'}`,
      timestamp: new Date(),
    });

    incident.updatedAt = new Date();
    this.incidents.set(incidentId, incident);
    return incident;
  }

  async resolveIncident(
    pscId: string,
    incidentId: string,
    dto: ResolveIncidentDto,
    resolver: string = 'supreme.guard@secureforce.ng',
  ): Promise<Incident> {
    const incident = await this.findById(pscId, incidentId);

    incident.status = IncidentStatus.RESOLVED;
    incident.resolvedAt = new Date();
    incident.resolutionNotes = dto.resolutionNotes;

    incident.actionHistory.push({
      id: `act-${Date.now()}`,
      action: 'INCIDENT_RESOLVED',
      performedBy: resolver,
      notes: dto.resolutionNotes,
      timestamp: new Date(),
    });

    incident.updatedAt = new Date();
    this.incidents.set(incidentId, incident);
    return incident;
  }

  async listIncidents(
    pscId: string,
    estateId?: string,
    isSos?: boolean,
  ): Promise<Incident[]> {
    let list = Array.from(this.incidents.values()).filter((i) => i.pscId === pscId);

    if (estateId) {
      list = list.filter((i) => i.estateId === estateId);
    }
    if (isSos !== undefined) {
      list = list.filter((i) => i.isSos === isSos);
    }

    return list.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  async findById(pscId: string, incidentId: string): Promise<Incident> {
    const incident = this.incidents.get(incidentId);
    if (!incident || incident.pscId !== pscId) {
      throw new NotFoundException(`Incident with ID ${incidentId} not found in this PSC`);
    }
    return incident;
  }
}
