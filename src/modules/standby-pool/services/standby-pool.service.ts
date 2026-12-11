import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Optional,
} from '@nestjs/common';
import { WorkforceService } from '../../workforce/services/workforce.service';
import { RosterService } from '../../roster/services/roster.service';
import { GuardProfile } from '../../workforce/interfaces/guard.interface';
import {
  QueryStandbyPoolDto,
  DispatchReplacementDto,
} from '../dto/standby-pool.dto';
import { AssignmentStatus } from '../../../common/enums/status.enum';
import { GrantScope } from '../../../common/enums/scope.enum';
import { ShiftAssignment } from '../../roster/interfaces/roster.interface';
import {
  GRANTS_PORT,
  IGrantsPort,
} from '../../grants/interfaces/grants-port.interface';

@Injectable()
export class StandbyPoolService {
  constructor(
    private readonly workforceService: WorkforceService,
    private readonly rosterService: RosterService,
    @Optional() @Inject(GRANTS_PORT) private readonly grantsPort?: IGrantsPort,
  ) {}

  /**
   * Step 13: Review Available and Eligible Guards in Standby Pool
   */
  async getStandbyGuards(
    pscId: string,
    query: QueryStandbyPoolDto,
  ): Promise<GuardProfile[]> {
    if (!query.shiftStartTime || !query.shiftEndTime) {
      const { guards } = await this.workforceService.listGuards(pscId, {
        isEligibleForDeployment: true,
        limit: 100,
      });
      return guards;
    }

    // Fetch eligible guards and overlapping shift assignments in parallel
    const [{ guards }, allAssignments] = await Promise.all([
      this.workforceService.listGuards(pscId, {
        isEligibleForDeployment: true,
        limit: 100,
      }),
      this.rosterService.listAssignments(pscId, {
        startDate: query.shiftStartTime,
        endDate: query.shiftEndTime,
      }),
    ]);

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

    // 1b. Verify active estate grant with GUARDS scope
    if (this.grantsPort) {
      const grant = await this.grantsPort.findActiveGrant(pscId, original.estateId);
      if (!grant || !grant.scopes.includes(GrantScope.GUARDS)) {
        throw new ForbiddenException(
          `Access denied: Active estate grant with GUARDS scope is required to dispatch replacement for estate ${original.estateId}`,
        );
      }
    }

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

    const replacementGuardName = `${replacementGuard.firstName} ${replacementGuard.lastName}`;

    // 3. Mark original assignment as REPLACED in memory and DB, preserving history
    const updatedOriginal = await this.rosterService.markShiftReplaced(
      pscId,
      original.id,
      replacementGuardName,
      dto.replacementNotes,
      dispatcher,
    );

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
        shiftStartTime: new Date(original.shiftStartTime).toISOString(),
        shiftEndTime: new Date(original.shiftEndTime).toISOString(),
        notes: `Standby replacement for original shift ${original.id}. Reason: ${dto.replacementNotes || 'No-show / absence replacement'}`,
      },
      dispatcher,
      {
        replacementForShiftId: original.id,
        replacementReason:
          dto.replacementNotes || 'No-show / absence replacement',
      },
    );

    return {
      originalAssignment: updatedOriginal,
      replacementAssignment,
    };
  }
}
