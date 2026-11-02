import { ContractsService } from './contracts.service';
import { ContractStatus } from '../../../common/enums/status.enum';
import { IGrantsPort } from '../../grants/interfaces/grants-port.interface';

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

function anyString(): string {
  return 'ACTIVE';
}
