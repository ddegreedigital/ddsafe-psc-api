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

  it('lists global trainings across guards with filters and supports invite token rotation', async () => {
    const pscId = 'psc-secureforce-001';

    await service.addTraining(pscId, 'guard-001', {
      courseTitle: 'VIP Close Protection',
      institution: 'NSCDC Academy',
      certificationDate: '2026-06-01',
      expiryDate: '2099-06-01',
    });

    const allTrainings = await service.listAllTrainings(pscId);
    expect(
      allTrainings.some(
        (t) =>
          t.guardId === 'guard-001' && t.courseTitle === 'VIP Close Protection',
      ),
    ).toBe(true);

    const filtered = await service.listAllTrainings(pscId, {
      guardId: 'guard-001',
      status: 'VALID',
      search: 'Close Protection',
    });
    expect(filtered.length).toBeGreaterThanOrEqual(1);
    expect(filtered.every((t) => t.guardId === 'guard-001')).toBe(true);

    const first = await service.getOrGenerateInviteToken(pscId);
    expect(first.inviteToken.startsWith('INV-PSC-')).toBe(true);

    const rotated = await service.rotateInviteToken(pscId);
    expect(rotated.inviteToken).not.toBe(first.inviteToken);

    await expect(
      service.selfOnboard(pscId, {
        inviteToken: first.inviteToken,
        firstName: 'Old',
        lastName: 'Token',
        phone: '+2348011112222',
        address: 'Lagos',
        guarantor: {
          fullName: 'G',
          phone: '+2348011112223',
          address: 'Lagos',
          relationship: 'Sibling',
        },
        licence: {
          licenceNumber: 'LIC-001',
          issuingAuthority: 'NSCDC',
          issueDate: '2026-01-01',
          expiryDate: '2028-01-01',
        },
      }),
    ).rejects.toThrow('Invalid or revoked guard onboarding invite token');

    const accepted = await service.selfOnboard(pscId, {
      inviteToken: rotated.inviteToken,
      firstName: 'Valid',
      lastName: 'Guard',
      phone: '+2348011112224',
      address: 'Lagos',
      guarantor: {
        fullName: 'G',
        phone: '+2348011112225',
        address: 'Lagos',
        relationship: 'Sibling',
      },
      licence: {
        licenceNumber: 'LIC-002',
        issuingAuthority: 'NSCDC',
        issueDate: '2026-01-01',
        expiryDate: '2028-01-01',
      },
    });
    expect(accepted.firstName).toBe('Valid');
  });
});
