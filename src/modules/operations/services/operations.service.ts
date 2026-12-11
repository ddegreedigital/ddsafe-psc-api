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

    if (authorizedGrants.length === 0) {
      return [];
    }

    const estateIds = Array.from(
      new Set(authorizedGrants.map((g) => g.estateId)),
    );
    const guardEstateIds = authorizedGrants
      .filter((g) => g.scopes.includes(GrantScope.GUARDS))
      .map((g) => g.estateId);
    const patrolEstateIds = authorizedGrants
      .filter((g) => g.scopes.includes(GrantScope.PATROL))
      .map((g) => g.estateId);
    const incidentEstateIds = authorizedGrants
      .filter(
        (g) =>
          g.scopes.includes(GrantScope.INCIDENTS) ||
          g.scopes.includes(GrantScope.SOS_LOCATION),
      )
      .map((g) => g.estateId);

    const dbReady = Boolean(this.prisma?.isDbConnected);

    const [
      estates,
      rosterShifts,
      shiftCountsGrouped,
      patrolAlertCountsGrouped,
      serviceEvents,
      dbIncidents,
    ] = await Promise.all([
      dbReady
        ? this.prisma!.estate
            .findMany({
              where: { id: { in: estateIds } },
              select: { id: true, name: true },
            })
            .catch(() => [])
        : Promise.resolve([]),
      guardEstateIds.length > 0 && this.rosterService
        ? this.rosterService.listAssignments(pscId, {})
        : Promise.resolve(null),
      guardEstateIds.length > 0 && !this.rosterService && dbReady
        ? this.prisma!.pscRosterShift
            .groupBy({
              by: ['estateId', 'shiftStatus'],
              where: {
                pscId,
                estateId: { in: guardEstateIds },
                shiftStatus: { notIn: ['CANCELLED', 'REPLACED'] },
              },
              _count: { _all: true },
            })
            .catch(() => [])
        : Promise.resolve([]),
      patrolEstateIds.length > 0 && dbReady
        ? this.prisma!.patrolAlert
            .groupBy({
              by: ['estateId'],
              where: { estateId: { in: patrolEstateIds }, resolved: false },
              _count: { _all: true },
            })
            .catch(() => [])
        : Promise.resolve([]),
      incidentEstateIds.length > 0 && this.incidentsService
        ? this.incidentsService.listIncidents(pscId)
        : Promise.resolve(null),
      incidentEstateIds.length > 0 && !this.incidentsService && dbReady
        ? this.prisma!.pscIncidentDispatch
            .findMany({
              where: {
                pscId,
                estateId: { in: incidentEstateIds },
                status: { not: 'RESOLVED' },
              },
              orderBy: { createdAt: 'desc' },
            })
            .catch(() => [])
        : Promise.resolve([]),
    ]);

    const estateNameById = new Map<string, string>();
    for (const est of estates) {
      if (est.name) {
        estateNameById.set(est.id, est.name);
      }
    }

    const shiftsByEstate = new Map<string, NonNullable<typeof rosterShifts>>();
    if (rosterShifts) {
      for (const s of rosterShifts) {
        const bucket = shiftsByEstate.get(s.estateId);
        if (bucket) bucket.push(s);
        else shiftsByEstate.set(s.estateId, [s]);
      }
    }

    const shiftCountsByEstate = new Map<
      string,
      { active: number; checkedIn: number }
    >();
    for (const row of shiftCountsGrouped) {
      const cur = shiftCountsByEstate.get(row.estateId) || {
        active: 0,
        checkedIn: 0,
      };
      const count = row._count._all;
      cur.active += count;
      if (row.shiftStatus === 'ONGOING' || row.shiftStatus === 'COMPLETED') {
        cur.checkedIn += count;
      }
      shiftCountsByEstate.set(row.estateId, cur);
    }

    const missedCheckpointsByEstate = new Map<string, number>();
    for (const row of patrolAlertCountsGrouped) {
      missedCheckpointsByEstate.set(row.estateId, row._count._all);
    }

    const serviceEventsByEstate = new Map<
      string,
      NonNullable<typeof serviceEvents>
    >();
    if (serviceEvents) {
      for (const ev of serviceEvents) {
        const bucket = serviceEventsByEstate.get(ev.estateId);
        if (bucket) bucket.push(ev);
        else serviceEventsByEstate.set(ev.estateId, [ev]);
      }
    }

    const dbIncidentsByEstate = new Map<
      string,
      Array<(typeof dbIncidents)[number]>
    >();
    for (const inc of dbIncidents) {
      const bucket = dbIncidentsByEstate.get(inc.estateId);
      if (bucket) bucket.push(inc);
      else dbIncidentsByEstate.set(inc.estateId, [inc]);
    }

    return authorizedGrants.map((g) => {
      const canReadGuards = g.scopes.includes(GrantScope.GUARDS);
      const canReadPatrol = g.scopes.includes(GrantScope.PATROL);
      const canReadIncidents = g.scopes.includes(GrantScope.INCIDENTS);
      const canReadSos = g.scopes.includes(GrantScope.SOS_LOCATION);

      const estateName =
        estateNameById.get(g.estateId) ||
        (g.estateId === 'estate-oderasafe'
          ? 'OderaSafe Estate'
          : `Estate ${g.estateId}`);

      let activeShiftsCount = 0;
      let guardsCheckedInCount = 0;
      let lateArrivalsCount = 0;
      let noShowCount = 0;

      if (canReadGuards && this.rosterService) {
        const shifts = shiftsByEstate.get(g.estateId) || [];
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
      } else if (canReadGuards) {
        const counts = shiftCountsByEstate.get(g.estateId);
        activeShiftsCount = counts?.active ?? 0;
        guardsCheckedInCount = counts?.checkedIn ?? 0;
      }

      const missedCheckpointsCount = canReadPatrol
        ? missedCheckpointsByEstate.get(g.estateId) ?? 0
        : 0;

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
        const allEvents = serviceEventsByEstate.get(g.estateId) || [];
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
      } else if (canReadIncidents || canReadSos) {
        const estateDbIncidents = dbIncidentsByEstate.get(g.estateId) || [];
        if (canReadIncidents) {
          activeIncidents = estateDbIncidents
            .filter((i) => !i.isSos)
            .map((i) => ({
              id: i.id,
              title: i.dispatchNotes || 'Reported Incident',
              severity: i.severity,
              reportedAt: i.createdAt,
            }));
        }
        if (canReadSos) {
          activeSos = estateDbIncidents
            .filter((i) => i.isSos)
            .map((i) => ({
              id: i.id,
              guardName: `Guard ${i.guardId}`,
              locationDescription: i.locationDescription || 'Perimeter',
              triggeredAt: i.createdAt,
            }));
        }
      }

      return {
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
      };
    });
  }
}
