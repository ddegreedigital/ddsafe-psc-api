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
    // Seed sample incident for OderaSafe Estate in memory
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

  private mapFromDb(db: any): Incident {
    return {
      id: db.id,
      pscId: db.pscId,
      estateId: db.estateId,
      siteId: 'site-oderasafe-main',
      isSos: db.isSos,
      title: db.isSos ? `EMERGENCY SOS: Guard ${db.guardId} in distress` : (db.dispatchNotes || 'Reported Incident'),
      description: db.isSos ? (db.distressNotes || 'Guard activated SOS distress trigger.') : (db.dispatchNotes || 'Incident reported'),
      severity: db.severity,
      status: db.status === 'RESOLVED' ? IncidentStatus.RESOLVED : (db.backupGuardId ? IncidentStatus.DISPATCHED : IncidentStatus.REPORTED),
      locationDescription: db.locationDescription || 'Estate Perimeter',
      evidencePhotos: [],
      reportedByGuardId: db.guardId,
      reportedByGuardName: `Guard ${db.guardId}`,
      dispatchedBackupGuardId: db.backupGuardId || undefined,
      resolutionNotes: db.resolutionNotes || undefined,
      resolvedAt: db.resolvedAt || undefined,
      actionHistory: [
        {
          id: `act-${db.id}-1`,
          action: db.isSos ? 'SOS_TRIGGERED' : 'INCIDENT_REPORTED',
          performedBy: `Guard ${db.guardId}`,
          notes: db.isSos ? db.distressNotes || 'Immediate physical distress button pressed' : db.dispatchNotes || 'Incident logged',
          timestamp: db.createdAt,
        },
      ],
      createdAt: db.createdAt,
      updatedAt: db.updatedAt,
    };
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

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscIncidentDispatch.create({
          data: {
            id,
            pscId,
            estateId: dto.estateId,
            incidentId: id,
            guardId: dto.reportedByGuardId || 'unknown',
            isSos: false,
            severity: dto.severity as any,
            locationDescription: dto.locationDescription,
            dispatchNotes: dto.description,
            status: 'REPORTED',
          },
        });
      } catch {
        // Fallback
      }
    }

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

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscIncidentDispatch.create({
          data: {
            id,
            pscId,
            estateId: dto.estateId,
            incidentId: id,
            guardId: dto.guardId,
            isSos: true,
            severity: 'CRITICAL',
            locationDescription: dto.locationDescription,
            distressNotes: dto.distressNotes,
            status: 'REPORTED',
          },
        });
      } catch {
        // Fallback
      }
    }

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

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscIncidentDispatch.update({
          where: { id: incidentId },
          data: {
            backupGuardId: dto.backupGuardId,
            dispatchNotes: dto.dispatchNotes,
            status: 'DISPATCHED',
          },
        });
      } catch {
        // Fallback
      }
    }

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

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscIncidentDispatch.update({
          where: { id: incidentId },
          data: {
            status: 'RESOLVED',
            resolutionNotes: dto.resolutionNotes,
            resolvedAt: new Date(),
            resolvedBy: resolver,
          },
        });
      } catch {
        // Fallback
      }
    }

    return incident;
  }

  async listIncidents(
    pscId: string,
    estateId?: string,
    isSos?: boolean,
    guardId?: string,
  ): Promise<Incident[]> {
    if (this.prisma?.isDbConnected) {
      try {
        const where: any = { pscId };
        if (estateId) where.estateId = estateId;
        if (isSos !== undefined) where.isSos = isSos;
        if (guardId) {
          where.OR = [
            { reportedByGuardId: guardId },
            { dispatchedBackupGuardId: guardId },
          ];
        }
        const dbList = await this.prisma.pscIncidentDispatch.findMany({
          where,
          orderBy: { createdAt: 'desc' },
        });
        if (dbList.length > 0) {
          return dbList.map((d) => this.mapFromDb(d));
        }
      } catch {
        // Fallback
      }
    }

    let list = Array.from(this.incidents.values()).filter((i) => i.pscId === pscId);

    if (estateId) {
      list = list.filter((i) => i.estateId === estateId);
    }
    if (isSos !== undefined) {
      list = list.filter((i) => i.isSos === isSos);
    }
    if (guardId) {
      list = list.filter(
        (i) =>
          i.reportedByGuardId === guardId ||
          i.dispatchedBackupGuardId === guardId,
      );
    }

    return list.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  async findById(pscId: string, incidentId: string): Promise<Incident> {
    const cached = this.incidents.get(incidentId);
    if (cached && cached.pscId === pscId) {
      return cached;
    }

    if (this.prisma?.isDbConnected) {
      try {
        const dbIncident = await this.prisma.pscIncidentDispatch.findFirst({
          where: { id: incidentId, pscId },
        });
        if (dbIncident) {
          const mapped = this.mapFromDb(dbIncident);
          this.incidents.set(mapped.id, mapped);
          return mapped;
        }
      } catch {
        // Fallback
      }
    }

    throw new NotFoundException(`Incident with ID ${incidentId} not found in this PSC`);
  }
}
