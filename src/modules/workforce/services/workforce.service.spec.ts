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
});
