import { WorkforceService } from './workforce.service';
import { EmploymentStatus, VettingStatus } from '../../../common/enums/status.enum';

describe('WorkforceService - Deployment Eligibility Engine', () => {
  let service: WorkforceService;

  beforeEach(() => {
    service = new WorkforceService();
  });

  it('should mark a guard as eligible when ACTIVE, VETTED, and licence is not expired', () => {
    const futureDate = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
    const result = service.evaluateDeploymentEligibility(
      EmploymentStatus.ACTIVE,
      VettingStatus.VETTED,
      futureDate,
    );

    expect(result.isEligible).toBe(true);
    expect(result.reasons).toHaveLength(0);
  });

  it('should mark a guard as ineligible when security licence has expired', () => {
    const pastDate = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
    const result = service.evaluateDeploymentEligibility(
      EmploymentStatus.ACTIVE,
      VettingStatus.VETTED,
      pastDate,
    );

    expect(result.isEligible).toBe(false);
    expect(result.reasons.some((r) => r.includes('licence is missing or expired'))).toBe(true);
  });

  it('should mark a guard as ineligible when pending background vetting', () => {
    const futureDate = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
    const result = service.evaluateDeploymentEligibility(
      EmploymentStatus.ACTIVE,
      VettingStatus.PENDING_VETTING,
      futureDate,
    );

    expect(result.isEligible).toBe(false);
    expect(result.reasons.some((r) => r.includes('PENDING_VETTING'))).toBe(true);
  });

  it('should list, approve, and reject self-onboarded guard applications', async () => {
    const pscId = 'psc-secureforce-001';
    const futureExpiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();

    const onboarded = await service.selfOnboard(pscId, {
      inviteToken: 'INV-PSC-TEST-001',
      firstName: 'Babatunde',
      lastName: 'Adeleke',
      phone: '+2348055556666',
      email: 'babatunde@example.com',
      address: '15 Community Road, Lagos',
      guarantor: {
        fullName: 'Chief Adewale',
        phone: '+2348031110000',
        address: '10 Allen Ave, Ikeja',
        relationship: 'Uncle',
      },
      licence: {
        licenceNumber: 'NSCDC/GRD/2026/11111',
        issuingAuthority: 'NSCDC',
        issueDate: '2026-01-01',
        expiryDate: futureExpiry,
      },
    });

    const pendingQueue = await service.listApplications(pscId, {});
    expect(pendingQueue.applications.some((g) => g.id === onboarded.id)).toBe(true);

    const approved = await service.approveApplication(
      pscId,
      onboarded.id,
      { employmentStatus: EmploymentStatus.ACTIVE, notes: 'Verified' },
      'hr@secureforce.ng',
    );
    expect(approved.vettingStatus).toBe(VettingStatus.VETTED);
    expect(approved.employmentStatus).toBe(EmploymentStatus.ACTIVE);
    expect(approved.isEligibleForDeployment).toBe(true);

    const rejected = await service.rejectApplication(
      pscId,
      'guard-002',
      { reason: 'Expired licence and failed check' },
      'hr@secureforce.ng',
    );
    expect(rejected.vettingStatus).toBe(VettingStatus.REJECTED);
    expect(rejected.employmentStatus).toBe(EmploymentStatus.INACTIVE);
    expect(rejected.rejectionReason).toBe('Expired licence and failed check');
    expect(rejected.isEligibleForDeployment).toBe(false);
  });
});
