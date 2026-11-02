import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { WorkforceService } from '../../workforce/services/workforce.service';
import { RosterService } from '../../roster/services/roster.service';
import { GuardProfile } from '../../workforce/interfaces/guard.interface';
import {
  QueryStandbyPoolDto,
  DispatchReplacementDto,
} from '../dto/standby-pool.dto';
import { AssignmentStatus } from '../../../common/enums/status.enum';
import { ShiftAssignment } from '../../roster/interfaces/roster.interface';

@Injectable()
export class StandbyPoolService {
  constructor(
    private readonly workforceService: WorkforceService,
    private readonly rosterService: RosterService,
  ) {}

  /**
   * Step 13: Review Available and Eligible Guards in Standby Pool
   */
  async getStandbyGuards(
    pscId: string,
    query: QueryStandbyPoolDto,
  ): Promise<GuardProfile[]> {
    // 1. Get all eligible guards in workforce pool
    const { guards } = await this.workforceService.listGuards(pscId, {
      isEligibleForDeployment: true,
      limit: 100,
    });

    if (!query.shiftStartTime || !query.shiftEndTime) {
      return guards;
    }

    const start = new Date(query.shiftStartTime);
    const end = new Date(query.shiftEndTime);

    // 2. Filter out guards who have overlapping shifts scheduled
    const allAssignments = await this.rosterService.listAssignments(pscId, {
      startDate: query.shiftStartTime,
      endDate: query.shiftEndTime,
    });

    const busyGuardIds = new Set(
      allAssignments
        .filter((a) => a.assignmentStatus !== AssignmentStatus.REPLACED)
        .map((a) => a.guardId),
    );

    return guards.filter((g) => !busyGuardIds.has(g.id));
  }

  /**
   * Step 13: Rapid Replacement Dispatch.
   * Preserves original assignment and replacement history.
   */
  async dispatchReplacement(
    pscId: string,
    dto: DispatchReplacementDto,
    dispatcher: string = 'supreme.guard@secureforce.ng',
  ): Promise<{
    originalAssignment: ShiftAssignment;
    replacementAssignment: ShiftAssignment;
  }> {
    // 1. Fetch original assignment
    const original = await this.rosterService.findById(pscId, dto.uncoveredAssignmentId);

    // 2. Fetch and validate replacement guard
    const replacementGuard = await this.workforceService.findById(
      pscId,
      dto.replacementGuardId,
    );

    if (!replacementGuard.isEligibleForDeployment) {
      throw new BadRequestException(
        `Selected replacement guard ${replacementGuard.firstName} ${replacementGuard.lastName} is not eligible for deployment: ${replacementGuard.ineligibilityReasons.join('; ')}`,
      );
    }

    // 3. Mark original assignment as REPLACED and preserve history
    original.assignmentStatus = AssignmentStatus.REPLACED;
    original.notes = original.notes
      ? `${original.notes} | Replaced by ${replacementGuard.firstName} ${replacementGuard.lastName} (${dto.replacementNotes || 'Emergency standby dispatch'})`
      : `Replaced by ${replacementGuard.firstName} ${replacementGuard.lastName} (${dto.replacementNotes || 'Emergency standby dispatch'})`;
    original.modifiedBy = dispatcher;
    original.updatedAt = new Date();

    // 4. Create new replacement shift assignment
    const replacementAssignment = await this.rosterService.assignGuardToShift(
      pscId,
      {
        estateId: original.estateId,
        siteId: original.siteId,
        contractId: original.contractId,
        postId: original.postId,
        postName: original.postName,
        guardId: dto.replacementGuardId,
        shiftStartTime: original.shiftStartTime.toISOString(),
        shiftEndTime: original.shiftEndTime.toISOString(),
        notes: `Standby replacement for original shift ${original.id}. Reason: ${dto.replacementNotes || 'No-show / absence replacement'}`,
      },
      dispatcher,
    );

    return {
      originalAssignment: original,
      replacementAssignment,
    };
  }
}
