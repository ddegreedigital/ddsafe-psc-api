import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  EstateGrant,
  GRANTS_PORT,
  IGrantsPort,
} from '../../grants/interfaces/grants-port.interface';
import {
  AssignmentStatus,
  GrantStatus,
  IncidentStatus,
} from '../../../common/enums/status.enum';
import { GrantScope } from '../../../common/enums/scope.enum';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { RosterService } from '../../roster/services/roster.service';
import { IncidentsService } from '../../incidents/services/incidents.service';
import { AuditsService } from '../../audits/services/audits.service';

export interface CrossEstateLiveStatus {
  estateId: string;
  estateName: string;
  permittedScopes: string[];
  activeShiftsCount: number;
  guardsCheckedInCount: number;
  lateArrivalsCount: number;
  noShowCount: number;
  missedCheckpointsCount: number;
  activeIncidents: Array<{ id: string; title: string; severity: string; reportedAt: Date }>;
  activeSos: Array<{ id: string; guardName: string; locationDescription: string; triggeredAt: Date }>;
}

@Injectable()
export class OperationsService {
  constructor(
    @Inject(GRANTS_PORT) private readonly grantsPort: IGrantsPort,
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly rosterService?: RosterService,
    @Optional() private readonly incidentsService?: IncidentsService,
    @Optional() private readonly auditsService?: AuditsService,
  ) {}

  async getCrossEstateOperations(pscId: string): Promise<CrossEstateLiveStatus[]> {
    const grants: EstateGrant[] = await this.grantsPort.listGrantsForPsc(pscId);
    const now = new Date();

    const authorizedGrants = grants.filter(
      (g: EstateGrant) =>
        g.status === GrantStatus.ACTIVE &&
        !g.revokedAt &&
        new Date(g.expiresAt) > now,
    );

    const results: CrossEstateLiveStatus[] = [];

    for (const g of authorizedGrants) {
      const canReadGuards = g.scopes.includes(GrantScope.GUARDS);
      const canReadPatrol = g.scopes.includes(GrantScope.PATROL);
      const canReadIncidents = g.scopes.includes(GrantScope.INCIDENTS);
      const canReadSos = g.scopes.includes(GrantScope.SOS_LOCATION);

      let estateName =
        g.estateId === 'estate-oderasafe'
          ? 'OderaSafe Estate'
          : `Estate ${g.estateId}`;
      if (this.prisma?.isDbConnected) {
        try {
          const estate = await this.prisma.estate.findUnique({
            where: { id: g.estateId },
            select: { name: true },
          });
          if (estate?.name) {
            estateName = estate.name;
          }
        } catch {
          // Fallback to default label
        }
      }

      let activeShiftsCount = 0;
      let guardsCheckedInCount = 0;
      let lateArrivalsCount = 0;
      let noShowCount = 0;
      let missedCheckpointsCount = 0;

      if (canReadGuards && this.rosterService) {
        const shifts = await this.rosterService.listAssignments(pscId, {
          estateId: g.estateId,
        });
        const liveShifts = shifts.filter(
          (s) => s.assignmentStatus !== AssignmentStatus.REPLACED,
        );
        activeShiftsCount = liveShifts.length;
        guardsCheckedInCount = liveShifts.filter(
          (s) =>
            s.assignmentStatus === AssignmentStatus.CHECKED_IN ||
            s.assignmentStatus === AssignmentStatus.LATE ||
            s.assignmentStatus === AssignmentStatus.COMPLETED,
        ).length;
        lateArrivalsCount = liveShifts.filter(
          (s) => s.assignmentStatus === AssignmentStatus.LATE,
        ).length;
        noShowCount = liveShifts.filter(
          (s) => s.assignmentStatus === AssignmentStatus.NO_SHOW,
        ).length;
      } else if (canReadGuards && this.prisma?.isDbConnected) {
        try {
          activeShiftsCount = await this.prisma.pscRosterShift.count({
            where: {
              pscId,
              estateId: g.estateId,
              shiftStatus: { notIn: ['CANCELLED', 'REPLACED'] },
            },
          });
          guardsCheckedInCount = await this.prisma.pscRosterShift.count({
            where: {
              pscId,
              estateId: g.estateId,
              shiftStatus: { in: ['ONGOING', 'COMPLETED'] },
            },
          });
        } catch {
          // Fallback
        }
      }

      if (canReadPatrol && this.prisma?.isDbConnected) {
        try {
          missedCheckpointsCount = await this.prisma.patrolAlert.count({
            where: { estateId: g.estateId, resolved: false },
          });
        } catch {
          // Fallback to 0
        }
      }

      let activeIncidents: Array<{
        id: string;
        title: string;
        severity: string;
        reportedAt: Date;
      }> = [];
      let activeSos: Array<{
        id: string;
        guardName: string;
        locationDescription: string;
        triggeredAt: Date;
      }> = [];

      if ((canReadIncidents || canReadSos) && this.incidentsService) {
        const allEvents = await this.incidentsService.listIncidents(
          pscId,
          g.estateId,
        );
        if (canReadIncidents) {
          activeIncidents = allEvents
            .filter((i) => !i.isSos && i.status !== IncidentStatus.RESOLVED)
            .map((i) => ({
              id: i.id,
              title: i.title,
              severity: i.severity,
              reportedAt: i.createdAt,
            }));
        }
        if (canReadSos) {
          activeSos = allEvents
            .filter((i) => i.isSos && i.status !== IncidentStatus.RESOLVED)
            .map((i) => ({
              id: i.id,
              guardName: i.reportedByGuardName || `Guard ${i.reportedByGuardId}`,
              locationDescription: i.locationDescription || 'Perimeter',
              triggeredAt: i.createdAt,
            }));
        }
      } else if ((canReadIncidents || canReadSos) && this.prisma?.isDbConnected) {
        try {
          const dbIncidents = await this.prisma.pscIncidentDispatch.findMany({
            where: {
              pscId,
              estateId: g.estateId,
              status: { not: 'RESOLVED' },
            },
            orderBy: { createdAt: 'desc' },
          });

          if (canReadIncidents) {
            activeIncidents = dbIncidents
              .filter((i) => !i.isSos)
              .map((i) => ({
                id: i.id,
                title: i.dispatchNotes || 'Reported Incident',
                severity: i.severity,
                reportedAt: i.createdAt,
              }));
          }

          if (canReadSos) {
            activeSos = dbIncidents
              .filter((i) => i.isSos)
              .map((i) => ({
                id: i.id,
                guardName: `Guard ${i.guardId}`,
                locationDescription: i.locationDescription || 'Perimeter',
                triggeredAt: i.createdAt,
              }));
          }
        } catch {
          // Fallback
        }
      }

      results.push({
        estateId: g.estateId,
        estateName,
        permittedScopes: g.scopes,
        activeShiftsCount,
        guardsCheckedInCount,
        lateArrivalsCount,
        noShowCount,
        missedCheckpointsCount,
        activeIncidents,
        activeSos,
      });
    }

    return results;
  }
}
