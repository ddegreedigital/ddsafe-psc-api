import { GrantScope } from '../../../common/enums/scope.enum';
import {
  AssignmentStatus,
  ContractStatus,
  GrantStatus,
  IncidentStatus,
} from '../../../common/enums/status.enum';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { EstateGrant, IGrantsPort } from '../../grants/interfaces/grants-port.interface';
import { OperationsService } from '../../operations/services/operations.service';
import { PortfolioService } from './portfolio.service';

describe('PortfolioService & OperationsService - Batched Multi-Estate Loading', () => {
  const grants: EstateGrant[] = [
    {
      id: 'g-1',
      pscId: 'psc-1',
      estateId: 'est-1',
      contractId: 'cnt-1',
      scopes: [GrantScope.GUARDS, GrantScope.PATROL, GrantScope.INCIDENTS, GrantScope.SOS_LOCATION],
      status: GrantStatus.ACTIVE,
      expiresAt: new Date(Date.now() + 86_400_000),
      approvedBy: 'admin@est1.ng',
      createdAt: new Date(),
    },
    {
      id: 'g-2',
      pscId: 'psc-1',
      estateId: 'est-2',
      contractId: 'cnt-2',
      scopes: [GrantScope.GUARDS, GrantScope.PATROL, GrantScope.INCIDENTS, GrantScope.SOS_LOCATION],
      status: GrantStatus.ACTIVE,
      expiresAt: new Date(Date.now() + 86_400_000),
      approvedBy: 'admin@est2.ng',
      createdAt: new Date(),
    },
    {
      id: 'g-3',
      pscId: 'psc-1',
      estateId: 'est-3',
      contractId: 'cnt-3',
      scopes: [GrantScope.GUARDS, GrantScope.PATROL, GrantScope.INCIDENTS, GrantScope.SOS_LOCATION],
      status: GrantStatus.ACTIVE,
      expiresAt: new Date(Date.now() + 86_400_000),
      approvedBy: 'admin@est3.ng',
      createdAt: new Date(),
    },
  ];

  it('batches estate, contract, roster, audit, and incident queries in PortfolioService.getClientPortfolio', async () => {
    const grantsPort: IGrantsPort = {
      findActiveGrant: jest.fn(),
      findGrantByEstate: jest.fn(),
      listGrantsForPsc: jest.fn(async () => grants),
      createGrant: jest.fn(),
      revokeGrant: jest.fn(),
      extendGrant: jest.fn(),
    };

    const estateFindMany = jest.fn(async () => [
      { id: 'est-1', name: 'Estate One' },
      { id: 'est-2', name: 'Estate Two' },
      { id: 'est-3', name: 'Estate Three' },
    ]);
    const mockPrisma = {
      isDbConnected: true,
      estate: { findMany: estateFindMany },
    } as unknown as PrismaService;

    const contractsService = {
      listContracts: jest.fn(async () => [
        { id: 'cnt-1', estateId: 'est-1', contractStatus: ContractStatus.ACTIVE, requiredGuardHeadcount: 10 },
        { id: 'cnt-2', estateId: 'est-2', contractStatus: ContractStatus.ACTIVE, requiredGuardHeadcount: 6 },
      ]),
    } as any;

    const rosterService = {
      listAssignments: jest.fn(async () => [
        { estateId: 'est-1', guardId: 'grd-1', assignmentStatus: AssignmentStatus.CHECKED_IN },
        { estateId: 'est-2', guardId: 'grd-2', assignmentStatus: AssignmentStatus.NO_SHOW },
      ]),
    } as any;

    const auditsService = {
      listAudits: jest.fn(async () => [
        { estateId: 'est-1', patrolComplianceScorePercent: 95, correctiveActions: [{ status: 'OPEN' }] },
      ]),
    } as any;

    const incidentsService = {
      listIncidents: jest.fn(async () => [
        { id: 'inc-1', estateId: 'est-1', isSos: false, status: IncidentStatus.REPORTED, createdAt: new Date() },
        { id: 'sos-1', estateId: 'est-3', isSos: true, status: IncidentStatus.REPORTED, createdAt: new Date() },
      ]),
    } as any;

    const portfolioService = new PortfolioService(
      grantsPort,
      contractsService,
      rosterService,
      incidentsService,
      auditsService,
      mockPrisma,
    );

    const summaries = await portfolioService.getClientPortfolio('psc-1');

    expect(summaries).toHaveLength(3);
    expect(summaries[0]).toMatchObject({
      estateId: 'est-1',
      estateName: 'Estate One',
      requiredHeadcount: 10,
      deployedHeadcount: 1,
      activeIncidentsCount: 1,
    });
    expect(summaries[2]).toMatchObject({
      estateId: 'est-3',
      estateName: 'Estate Three',
      activeSosCount: 1,
    });

    // Each underlying service/DB call runs ONCE regardless of having 3 estates
    expect(estateFindMany).toHaveBeenCalledTimes(1);
    expect(contractsService.listContracts).toHaveBeenCalledTimes(1);
    expect(rosterService.listAssignments).toHaveBeenCalledTimes(1);
    expect(auditsService.listAudits).toHaveBeenCalledTimes(1);
    expect(incidentsService.listIncidents).toHaveBeenCalledTimes(1);
  });

  it('batches estate, roster, patrolAlert, and incident queries in OperationsService.getCrossEstateOperations', async () => {
    const grantsPort: IGrantsPort = {
      findActiveGrant: jest.fn(),
      findGrantByEstate: jest.fn(),
      listGrantsForPsc: jest.fn(async () => grants),
      createGrant: jest.fn(),
      revokeGrant: jest.fn(),
      extendGrant: jest.fn(),
    };

    const estateFindMany = jest.fn(async () => [
      { id: 'est-1', name: 'Estate One' },
      { id: 'est-2', name: 'Estate Two' },
      { id: 'est-3', name: 'Estate Three' },
    ]);
    const patrolAlertGroupBy = jest.fn(async () => [
      { estateId: 'est-2', _count: { _all: 4 } },
    ]);
    const mockPrisma = {
      isDbConnected: true,
      estate: { findMany: estateFindMany },
      patrolAlert: { groupBy: patrolAlertGroupBy },
    } as unknown as PrismaService;

    const rosterService = {
      listAssignments: jest.fn(async () => [
        { estateId: 'est-1', guardId: 'grd-1', assignmentStatus: AssignmentStatus.LATE },
      ]),
    } as any;

    const incidentsService = {
      listIncidents: jest.fn(async () => [
        {
          id: 'inc-1',
          estateId: 'est-1',
          isSos: false,
          title: 'Gate breach',
          severity: 'HIGH',
          status: IncidentStatus.REPORTED,
          createdAt: new Date(),
        },
      ]),
    } as any;

    const opsService = new OperationsService(
      grantsPort,
      mockPrisma,
      rosterService,
      incidentsService,
    );

    const statusList = await opsService.getCrossEstateOperations('psc-1');

    expect(statusList).toHaveLength(3);
    expect(statusList[0]).toMatchObject({
      estateId: 'est-1',
      estateName: 'Estate One',
      activeShiftsCount: 1,
      lateArrivalsCount: 1,
    });
    expect(statusList[0].activeIncidents).toHaveLength(1);
    expect(statusList[1].missedCheckpointsCount).toBe(4);

    expect(estateFindMany).toHaveBeenCalledTimes(1);
    expect(patrolAlertGroupBy).toHaveBeenCalledTimes(1);
    expect(rosterService.listAssignments).toHaveBeenCalledTimes(1);
    expect(incidentsService.listIncidents).toHaveBeenCalledTimes(1);
  });
});
