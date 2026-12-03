import { RosterService } from './roster.service';
import { WorkforceService } from '../../workforce/services/workforce.service';
import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  AbsenceType,
  AssignmentStatus,
  EmploymentStatus,
  VettingStatus,
} from '../../../common/enums/status.enum';

describe('RosterService - Allocation, Ineligibility & Double-Booking Collision Detection', () => {
  let rosterService: RosterService;
  let workforceService: WorkforceService;
  const pscId = 'psc-secureforce-001';

  beforeEach(() => {
    workforceService = new WorkforceService();
    rosterService = new RosterService(workforceService);
  });

  it('should assign an eligible guard to a shift', async () => {
    const assignment = await rosterService.assignGuardToShift(pscId, {
      estateId: 'estate-oderasafe',
      siteId: 'site-oderasafe-main',
      contractId: 'contract-oderasafe-001',
      postId: 'post-02',
      postName: 'North Gate Post',
      guardId: 'guard-001', // Eligible seed guard
      shiftStartTime: '2026-11-05T06:00:00.000Z',
      shiftEndTime: '2026-11-05T18:00:00.000Z',
    });

    expect(assignment.guardId).toBe('guard-001');
    expect(assignment.assignmentStatus).toBe(AssignmentStatus.SCHEDULED);
    expect(assignment.isPublished).toBe(false);
  });

  it('should throw BadRequestException when attempting to assign an ineligible guard', async () => {
    await expect(
      rosterService.assignGuardToShift(pscId, {
        estateId: 'estate-oderasafe',
        siteId: 'site-oderasafe-main',
        contractId: 'contract-oderasafe-001',
        postId: 'post-02',
        postName: 'North Gate Post',
        guardId: 'guard-002', // Ineligible seed guard (expired licence)
        shiftStartTime: '2026-11-05T06:00:00.000Z',
        shiftEndTime: '2026-11-05T18:00:00.000Z',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('should throw ConflictException on overlapping shift times (double-booking collision)', async () => {
    // First assignment: 06:00 to 18:00
    await rosterService.assignGuardToShift(pscId, {
      estateId: 'estate-oderasafe',
      siteId: 'site-oderasafe-main',
      contractId: 'contract-oderasafe-001',
      postId: 'post-01',
      postName: 'Main Gate Access Post',
      guardId: 'guard-001',
      shiftStartTime: '2026-11-02T06:00:00.000Z',
      shiftEndTime: '2026-11-02T18:00:00.000Z',
    });

    // Overlapping attempt: 12:00 to 20:00 on same day for same guard at another estate
    await expect(
      rosterService.assignGuardToShift(pscId, {
        estateId: 'estate-other',
        siteId: 'site-other-main',
        contractId: 'contract-other-001',
        postId: 'post-99',
        postName: 'Perimeter Beat',
        guardId: 'guard-001',
        shiftStartTime: '2026-11-02T12:00:00.000Z',
        shiftEndTime: '2026-11-02T20:00:00.000Z',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('should preview and apply auto-generated roster and toggle attendance excuse', async () => {
    const preview = await rosterService.previewAutoGenerateRoster(pscId, {
      estateId: 'estate-oderasafe',
      siteId: 'site-oderasafe-main',
      contractId: 'contract-oderasafe-001',
      startDate: '2026-12-01T00:00:00.000Z',
      endDate: '2026-12-02T23:59:59.000Z',
      shiftPatterns: ['DAY_12HR', 'NIGHT_12HR'],
    });

    expect(preview.totalRequiredSlots).toBe(4);
    expect(preview.proposedCount).toBe(4);
    expect(preview.uncoveredSlotsCount).toBe(0);

    const applied = await rosterService.applyAutoGenerateRoster(
      pscId,
      {
        estateId: 'estate-oderasafe',
        siteId: 'site-oderasafe-main',
        contractId: 'contract-oderasafe-001',
        startDate: '2026-12-01T00:00:00.000Z',
        endDate: '2026-12-02T23:59:59.000Z',
        shiftPatterns: ['DAY_12HR', 'NIGHT_12HR'],
      },
      'supreme.guard@secureforce.ng',
    );

    expect(applied.createdCount).toBe(4);
    expect(applied.skippedCount).toBe(0);

    const firstShiftId = applied.createdShifts[0].id;
    const excused = await rosterService.updateAttendanceExcuse(
      pscId,
      firstShiftId,
      {
        absenceType: AbsenceType.EXCUSED,
        excuseReason: 'Hospital medical report verified',
      },
      'hr.manager@secureforce.ng',
    );
    expect(excused.absenceType).toBe(AbsenceType.EXCUSED);
    expect(excused.excuseReason).toBe('Hospital medical report verified');

    const unexcused = await rosterService.updateAttendanceExcuse(
      pscId,
      firstShiftId,
      {
        absenceType: AbsenceType.UNEXCUSED,
        excuseReason: 'No valid documentation submitted',
      },
      'hr.manager@secureforce.ng',
    );
    expect(unexcused.absenceType).toBe(AbsenceType.UNEXCUSED);
  });
});
