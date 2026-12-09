import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { ContractsService } from './contracts.service';
import { ContractStatus } from '../../../common/enums/status.enum';
import { IGrantsPort } from '../../grants/interfaces/grants-port.interface';
import { PrismaService } from '../../../common/prisma/prisma.service';

describe('ContractsService - Lifecycle & Grant Revocation on Termination', () => {
  let service: ContractsService;
  let mockGrantsPort: jest.Mocked<IGrantsPort>;

  beforeEach(() => {
    mockGrantsPort = {
      findActiveGrant: jest.fn(),
      listGrantsForPsc: jest.fn(),
      createGrant: jest.fn(),
      revokeGrant: jest.fn(),
      extendGrant: jest.fn(),
    } as any;

    service = new ContractsService(mockGrantsPort);
  });

  it('should create a contract in PENDING_AUTHORIZATION status without granting access', async () => {
    const pscId = 'psc-test-01';
    const contract = await service.createContract(pscId, {
      estateId: 'estate-test',
      contractReference: 'CNT-TEST-001',
      startDate: '2026-11-01T00:00:00.000Z',
      endDate: '2027-11-01T00:00:00.000Z',
      requiredGuardHeadcount: 10,
      shiftPatterns: ['DAY_12HR'],
      securityPostRequirements: [{ postName: 'Main Gate', headcount: 4 }],
      serviceLevelAgreements: {
        minAttendanceRatePercent: 95,
        incidentResponseTimeMinutes: 10,
        patrolCoveragePercent: 90,
      },
      serviceCategoryIds: ['srv-001'],
      agreedFee: 1000000,
      billingMethod: 'PER_DEPLOYED_GUARD',
      billingFrequency: 'MONTHLY',
    });

    expect(contract.contractStatus).toBe(ContractStatus.PENDING_AUTHORIZATION);
    expect(contract.contractReference).toBe('CNT-TEST-001');
  });

  it('should immediately revoke active estate grant upon contract termination', async () => {
    const pscId = 'psc-secureforce-001';
    const contractId = 'contract-oderasafe-001';

    const testGrant = {
      id: 'grant-oderasafe-001',
      pscId,
      estateId: 'estate-oderasafe',
      contractId,
      scopes: [],
      status: anyString() as any,
      expiresAt: new Date(),
      approvedBy: 'admin',
      createdAt: new Date(),
    };

    mockGrantsPort.findActiveGrant.mockResolvedValue(testGrant);
    mockGrantsPort.listGrantsForPsc.mockResolvedValue([testGrant]);

    const terminated = await service.terminateContract(pscId, contractId, {
      terminationReason: 'Mutual agreement to terminate',
    });

    expect(terminated.contractStatus).toBe(ContractStatus.TERMINATED);
    expect(mockGrantsPort.revokeGrant).toHaveBeenCalledWith(
      'grant-oderasafe-001',
      'system-contract-termination',
      expect.stringContaining('Mutual agreement to terminate'),
    );
  });
});

describe('ContractsService - PostgreSQL Persistence & Non-Hub Client Support', () => {
  const baseDto = {
    estateId: 'bank-gtb-vi-001',
    contractReference: 'CNT-GTB-2026-001',
    startDate: '2026-11-01T00:00:00.000Z',
    endDate: '2027-11-01T00:00:00.000Z',
    requiredGuardHeadcount: 12,
    shiftPatterns: ['DAY_12HR', 'NIGHT_12HR'],
    securityPostRequirements: [{ postName: 'Vault & Lobby Post', headcount: 6 }],
    serviceLevelAgreements: {
      minAttendanceRatePercent: 98,
      incidentResponseTimeMinutes: 5,
      patrolCoveragePercent: 95,
    },
    serviceCategoryIds: ['srv-001'],
    agreedFee: 1800000,
    billingMethod: 'PER_DEPLOYED_GUARD',
    billingFrequency: 'MONTHLY',
  };

  function createMockGrantsPort(): jest.Mocked<IGrantsPort> {
    return {
      findActiveGrant: jest.fn(),
      listGrantsForPsc: jest.fn().mockResolvedValue([]),
      createGrant: jest.fn(),
      revokeGrant: jest.fn(),
      extendGrant: jest.fn(),
    } as any;
  }

  function createDbBackedPrisma() {
    const dbRows: any[] = [];
    const prisma = {
      isDbConnected: true,
      ensureConnected: jest.fn().mockResolvedValue(true),
      pscContract: {
        findFirst: jest.fn(async ({ where }: any) => {
          return (
            dbRows.find(
              (r) =>
                (where.id ? r.id === where.id : true) &&
                (where.pscId ? r.pscId === where.pscId : true) &&
                (where.contractReference
                  ? r.contractReference === where.contractReference
                  : true),
            ) || null
          );
        }),
        create: jest.fn(async ({ data }: any) => {
          const row = {
            ...data,
            renewalHistory: [],
            terminationReason: null,
            terminatedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          dbRows.push(row);
          return row;
        }),
        findMany: jest.fn(async ({ where }: any) => {
          return dbRows.filter(
            (r) =>
              (where.pscId ? r.pscId === where.pscId : true) &&
              (where.estateId ? r.estateId === where.estateId : true),
          );
        }),
      },
    };
    return { prisma: prisma as unknown as PrismaService, mock: prisma, dbRows };
  }

  it('persists non-Hub client contracts to DB and returns DB rows directly including empty arrays', async () => {
    const { prisma, mock } = createDbBackedPrisma();
    const service = new ContractsService(createMockGrantsPort(), prisma);

    // Initially empty DB for psc-secureforce-001 must return [] (not in-memory seed)
    const initialList = await service.listContracts('psc-secureforce-001');
    expect(initialList).toEqual([]);

    const created = await service.createContract('psc-custom-001', baseDto);
    expect(mock.pscContract.create).toHaveBeenCalledTimes(1);
    expect(created.estateId).toBe('bank-gtb-vi-001');
    expect(created.contractStatus).toBe(ContractStatus.PENDING_AUTHORIZATION);

    const listed = await service.listContracts('psc-custom-001');
    expect(listed).toHaveLength(1);
    expect(listed[0].id).toBe(created.id);
    expect(listed[0].estateId).toBe('bank-gtb-vi-001');
  });

  it('throws on DB failure during createContract and does not leak into in-memory state', async () => {
    const { prisma, mock } = createDbBackedPrisma();
    mock.pscContract.create.mockRejectedValueOnce(new Error('DB connection lost'));
    const service = new ContractsService(createMockGrantsPort(), prisma);

    await expect(service.createContract('psc-custom-001', baseDto)).rejects.toThrow(
      'DB connection lost',
    );
    expect((service as any).contracts.size).toBe(1); // Only the initial constructor seed
    expect(await service.listContracts('psc-custom-001')).toEqual([]);
  });

  it('maps Prisma P2002 to ConflictException and P2003 to BadRequestException', async () => {
    const { prisma, mock } = createDbBackedPrisma();
    const service = new ContractsService(createMockGrantsPort(), prisma);

    mock.pscContract.create.mockRejectedValueOnce({ code: 'P2002', message: 'Unique constraint' });
    await expect(service.createContract('psc-custom-001', baseDto)).rejects.toBeInstanceOf(
      ConflictException,
    );

    mock.pscContract.create.mockRejectedValueOnce({ code: 'P2003', message: 'FK constraint' });
    await expect(service.createContract('psc-custom-001', baseDto)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('retains created contracts across service restarts when backed by PostgreSQL', async () => {
    const { prisma } = createDbBackedPrisma();
    const firstInstance = new ContractsService(createMockGrantsPort(), prisma);

    const created = await firstInstance.createContract('psc-custom-001', baseDto);

    // Simulate server restart / new process instance backed by the same DB
    const restartedInstance = new ContractsService(createMockGrantsPort(), prisma);
    const listedAfterRestart = await restartedInstance.listContracts('psc-custom-001');

    expect(listedAfterRestart).toHaveLength(1);
    expect(listedAfterRestart[0].id).toBe(created.id);
    expect(listedAfterRestart[0].contractReference).toBe('CNT-GTB-2026-001');
  });

  it('records client termination request without terminating contract and emits notification event', async () => {
    const mockEventEmitter = { emit: jest.fn() } as any;
    const service = new ContractsService(
      createMockGrantsPort(),
      undefined,
      undefined,
      undefined,
      undefined,
      mockEventEmitter,
    );

    const request = await service.requestTermination(
      'psc-secureforce-001',
      'estate-oderasafe',
      'contract-oderasafe-001',
      {
        id: 'user-estate-001',
        email: 'client@oderasafe.ng',
        principalType: 'ESTATE_ADMIN',
        pscId: 'psc-secureforce-001',
        estateId: 'estate-oderasafe',
        roles: [],
      },
      {
        reason: 'End of annual security review cycle',
        preferredEndDate: '2026-12-31T23:59:59.000Z',
      },
    );

    expect(request.status).toBe('PENDING');
    const contract = await service.findById(
      'psc-secureforce-001',
      'contract-oderasafe-001',
    );
    expect(contract.contractStatus).toBe(ContractStatus.ACTIVE);
    expect(mockEventEmitter.emit).toHaveBeenCalledWith(
      'contracts.termination.requested',
      expect.objectContaining({
        contractId: 'contract-oderasafe-001',
        estateId: 'estate-oderasafe',
      }),
    );

    await expect(
      service.requestTermination(
        'psc-secureforce-001',
        'estate-wrong',
        'contract-oderasafe-001',
        {
          id: 'user-estate-999',
          email: 'other@estate.ng',
          principalType: 'ESTATE_ADMIN',
          pscId: 'psc-secureforce-001',
          estateId: 'estate-wrong',
          roles: [],
        },
        { reason: 'Unauthorized cross-estate termination' },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('approves or rejects a client termination request and terminates contract on approval', async () => {
    const grantsPort = createMockGrantsPort();
    const service = new ContractsService(grantsPort);

    const request1 = await service.requestTermination(
      'psc-secureforce-001',
      'estate-oderasafe',
      'contract-oderasafe-001',
      {
        id: 'user-estate-001',
        email: 'client@oderasafe.ng',
        principalType: 'ESTATE_ADMIN',
        pscId: 'psc-secureforce-001',
        estateId: 'estate-oderasafe',
        roles: [],
      },
      { reason: 'Need to revise terms' },
    );

    const rejected = await service.reviewTerminationRequest(
      'psc-secureforce-001',
      'contract-oderasafe-001',
      request1.id,
      {
        id: 'admin-001',
        email: 'admin@secureforce.ng',
        principalType: 'PSC_USER',
        pscId: 'psc-secureforce-001',
        roles: [],
      },
      { status: 'REJECTED', reviewNotes: 'Discussed renewal discount instead' },
    );

    expect(rejected.request.status).toBe('REJECTED');
    expect(rejected.request.reviewedByUserId).toBe('admin-001');
    expect(rejected.contract.contractStatus).toBe(ContractStatus.ACTIVE);

    await expect(
      service.reviewTerminationRequest(
        'psc-secureforce-001',
        'contract-oderasafe-001',
        request1.id,
        undefined,
        { status: 'APPROVED' },
      ),
    ).rejects.toThrow(BadRequestException);

    const request2 = await service.requestTermination(
      'psc-secureforce-001',
      'estate-oderasafe',
      'contract-oderasafe-001',
      {
        id: 'user-estate-001',
        email: 'client@oderasafe.ng',
        principalType: 'ESTATE_ADMIN',
        pscId: 'psc-secureforce-001',
        estateId: 'estate-oderasafe',
        roles: [],
      },
      {
        reason: 'Final exit at quarter end',
        preferredEndDate: '2026-12-31T23:59:59.000Z',
      },
    );

    const approved = await service.reviewTerminationRequest(
      'psc-secureforce-001',
      'contract-oderasafe-001',
      request2.id,
      {
        id: 'admin-001',
        email: 'admin@secureforce.ng',
        principalType: 'PSC_USER',
        pscId: 'psc-secureforce-001',
        roles: [],
      },
      { status: 'APPROVED', reviewNotes: 'Approved as requested' },
    );

    expect(approved.request.status).toBe('APPROVED');
    expect(approved.contract.contractStatus).toBe(ContractStatus.TERMINATED);
  });
});

function anyString(): string {
  return 'ACTIVE';
}
