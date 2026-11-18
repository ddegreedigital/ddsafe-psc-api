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

    // 3. For each authorized estate, compile real operational summary metrics
    const summaries: PortfolioEstateSummary[] = [];

    for (const grant of activeGrants) {
      let estateName =
        grant.estateId === 'estate-oderasafe'
          ? 'OderaSafe Estate'
          : `Estate ${grant.estateId}`;
      if (this.prisma?.isDbConnected) {
        try {
          const estate = await this.prisma.estate.findUnique({
            where: { id: grant.estateId },
            select: { name: true },
          });
          if (estate?.name) {
            estateName = estate.name;
          }
        } catch {
          // Fallback to default label
        }
      }

      const contracts = this.contractsService
        ? await this.contractsService.listContracts(pscId, grant.estateId)
        : [];
      const contract =
        contracts.find((c) => c.id === grant.contractId) || contracts[0];

      const shifts =
        this.rosterService && grant.scopes.includes(GrantScope.GUARDS)
          ? await this.rosterService.listAssignments(pscId, {
              estateId: grant.estateId,
            })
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

      const audits = this.auditsService
        ? await this.auditsService.listAudits(pscId, grant.estateId)
        : [];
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

      const allIncidents = this.incidentsService
        ? await this.incidentsService.listIncidents(pscId, grant.estateId)
        : [];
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

      summaries.push({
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
      });
    }

    return summaries;
  }
}
