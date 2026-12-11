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
import { ContractsService } from '../../contracts/services/contracts.service';
import { RosterService } from '../../roster/services/roster.service';
import { IncidentsService } from '../../incidents/services/incidents.service';
import { AuditsService } from '../../audits/services/audits.service';
import { PrismaService } from '../../../common/prisma/prisma.service';

export interface PortfolioEstateSummary {
  estateId: string;
  estateName: string;
  contractStatus: string;
  grantStatus: GrantStatus;
  grantExpiresAt: Date;
  permittedScopes: string[];
  requiredHeadcount: number;
  deployedHeadcount: number;
  rosterCoveragePercent: number;
  patrolCompliancePercent: number;
  activeIncidentsCount: number;
  activeSosCount: number;
  outstandingIssuesCount: number;
}

@Injectable()
export class PortfolioService {
  constructor(
    @Inject(GRANTS_PORT) private readonly grantsPort: IGrantsPort,
    @Optional() private readonly contractsService?: ContractsService,
    @Optional() private readonly rosterService?: RosterService,
    @Optional() private readonly incidentsService?: IncidentsService,
    @Optional() private readonly auditsService?: AuditsService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  async getClientPortfolio(pscId: string): Promise<PortfolioEstateSummary[]> {
    // 1. Fetch only grants belonging to this PSC
    const allGrants: EstateGrant[] = await this.grantsPort.listGrantsForPsc(pscId);
    const now = new Date();

    // 2. Filter strictly for active, non-expired grants
    const activeGrants = allGrants.filter(
      (g: EstateGrant) =>
        g.status === GrantStatus.ACTIVE &&
        !g.revokedAt &&
        new Date(g.expiresAt) > now,
    );

    if (activeGrants.length === 0) {
      return [];
    }

    const estateIds = Array.from(new Set(activeGrants.map((g) => g.estateId)));
    const hasGuardsScope = activeGrants.some((g) =>
      g.scopes.includes(GrantScope.GUARDS),
    );
    const hasIncidentsOrSosScope = activeGrants.some(
      (g) =>
        g.scopes.includes(GrantScope.INCIDENTS) ||
        g.scopes.includes(GrantScope.SOS_LOCATION),
    );

    // 3. Batch-fetch all required operational datasets in one parallel wave
    const [estates, allContracts, allShifts, allAudits, allEvents] =
      await Promise.all([
        this.prisma?.isDbConnected
          ? this.prisma.estate
              .findMany({
                where: { id: { in: estateIds } },
                select: { id: true, name: true },
              })
              .catch(() => [])
          : Promise.resolve([]),
        this.contractsService
          ? this.contractsService.listContracts(pscId)
          : Promise.resolve([]),
        this.rosterService && hasGuardsScope
          ? this.rosterService.listAssignments(pscId, {})
          : Promise.resolve([]),
        this.auditsService
          ? this.auditsService.listAudits(pscId)
          : Promise.resolve([]),
        this.incidentsService && hasIncidentsOrSosScope
          ? this.incidentsService.listIncidents(pscId)
          : Promise.resolve([]),
      ]);

    const estateNameById = new Map<string, string>();
    for (const est of estates) {
      if (est.name) {
        estateNameById.set(est.id, est.name);
      }
    }

    const contractsByEstate = new Map<string, typeof allContracts>();
    for (const c of allContracts) {
      const bucket = contractsByEstate.get(c.estateId);
      if (bucket) bucket.push(c);
      else contractsByEstate.set(c.estateId, [c]);
    }

    const shiftsByEstate = new Map<string, typeof allShifts>();
    for (const s of allShifts) {
      const bucket = shiftsByEstate.get(s.estateId);
      if (bucket) bucket.push(s);
      else shiftsByEstate.set(s.estateId, [s]);
    }

    const auditsByEstate = new Map<string, typeof allAudits>();
    for (const a of allAudits) {
      const bucket = auditsByEstate.get(a.estateId);
      if (bucket) bucket.push(a);
      else auditsByEstate.set(a.estateId, [a]);
    }

    const eventsByEstate = new Map<string, typeof allEvents>();
    for (const ev of allEvents) {
      const bucket = eventsByEstate.get(ev.estateId);
      if (bucket) bucket.push(ev);
      else eventsByEstate.set(ev.estateId, [ev]);
    }

    // 4. Compile operational summary metrics per authorized estate in memory
    return activeGrants.map((grant) => {
      const estateName =
        estateNameById.get(grant.estateId) ||
        (grant.estateId === 'estate-oderasafe'
          ? 'OderaSafe Estate'
          : `Estate ${grant.estateId}`);

      const contracts = contractsByEstate.get(grant.estateId) || [];
      const contract =
        contracts.find((c) => c.id === grant.contractId) || contracts[0];

      const shifts = grant.scopes.includes(GrantScope.GUARDS)
        ? shiftsByEstate.get(grant.estateId) || []
        : [];
      const nonReplacedShifts = shifts.filter(
        (s) => s.assignmentStatus !== AssignmentStatus.REPLACED,
      );
      const coveredShifts = nonReplacedShifts.filter(
        (s) => s.assignmentStatus !== AssignmentStatus.NO_SHOW,
      );
      const deployedHeadcount = new Set(coveredShifts.map((s) => s.guardId)).size;
      const rosterCoveragePercent =
        nonReplacedShifts.length > 0
          ? Math.round((coveredShifts.length / nonReplacedShifts.length) * 1000) /
            10
          : 0;

      const audits = auditsByEstate.get(grant.estateId) || [];
      const patrolCompliancePercent = grant.scopes.includes(GrantScope.PATROL)
        ? audits.length > 0
          ? Math.round(
              (audits.reduce((sum, a) => sum + a.patrolComplianceScorePercent, 0) /
                audits.length) *
                10,
            ) / 10
          : 100
        : 0;

      const openCorrectiveActions = audits.reduce(
        (sum, a) =>
          sum + a.correctiveActions.filter((ca) => ca.status !== 'RESOLVED').length,
        0,
      );

      const allIncidents = eventsByEstate.get(grant.estateId) || [];
      const activeIncidentsCount = grant.scopes.includes(GrantScope.INCIDENTS)
        ? allIncidents.filter(
            (i) => !i.isSos && i.status !== IncidentStatus.RESOLVED,
          ).length
        : 0;
      const activeSosCount = grant.scopes.includes(GrantScope.SOS_LOCATION)
        ? allIncidents.filter(
            (i) => i.isSos && i.status !== IncidentStatus.RESOLVED,
          ).length
        : 0;

      return {
        estateId: grant.estateId,
        estateName,
        contractStatus: contract?.contractStatus || 'ACTIVE',
        grantStatus: grant.status,
        grantExpiresAt: grant.expiresAt,
        permittedScopes: grant.scopes,
        requiredHeadcount: contract?.requiredGuardHeadcount ?? 0,
        deployedHeadcount,
        rosterCoveragePercent,
        patrolCompliancePercent,
        activeIncidentsCount,
        activeSosCount,
        outstandingIssuesCount:
          openCorrectiveActions + activeIncidentsCount + activeSosCount,
      };
    });
  }
}
