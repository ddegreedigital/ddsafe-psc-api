import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import {
  ShiftAssignment,
  ShiftPatrolScan,
  MasterRosterPeriod,
} from '../interfaces/roster.interface';
import {
  CreateShiftAssignmentDto,
  FlagNoShowDto,
  PublishRosterDto,
  QueryRosterDto,
  RecordPatrolScanDto,
  ShiftCheckInDto,
  ShiftCheckOutDto,
} from '../dto/create-shift-assignment.dto';
import { WorkforceService } from '../../workforce/services/workforce.service';
import { SitesService } from '../../sites/services/sites.service';
import { AssignmentStatus } from '../../../common/enums/status.enum';

@Injectable()
export class RosterService {
  private assignments: Map<string, ShiftAssignment> = new Map();

  constructor(
    private readonly workforceService: WorkforceService,
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly sitesService?: SitesService,
  ) {
    // Seed initial assignment for guard-001 (Emeka Okafor)
    const defaultPscId = 'psc-secureforce-001';
    const seedAssignment: ShiftAssignment = {
      id: 'shift-001',
      pscId: defaultPscId,
      estateId: 'estate-oderasafe',
      siteId: 'site-oderasafe-main',
      contractId: 'contract-oderasafe-001',
      postId: 'post-01',
      postName: 'Main Gate Access Post',
      guardId: 'guard-001',
      guardName: 'Emeka Okafor',
      shiftStartTime: new Date('2026-11-01T06:00:00.000Z'),
      shiftEndTime: new Date('2026-11-01T18:00:00.000Z'),
      assignmentStatus: AssignmentStatus.SCHEDULED,
      isPublished: true,
      notes: 'Initial day shift cover',
      createdBy: 'psc.superadmin@secureforce.ng',
      modifiedBy: 'psc.superadmin@secureforce.ng',
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.assignments.set(seedAssignment.id, seedAssignment);
  }

  /**
   * Step 9: Allocate Guard and Prevent Double-Booking Collisions
   */
  async assignGuardToShift(
    pscId: string,
    dto: CreateShiftAssignmentDto,
    performedBy: string = 'operations@secureforce.ng',
    replacementMeta?: { replacementForShiftId?: string; replacementReason?: string },
  ): Promise<ShiftAssignment> {
    // 1. Verify guard belongs to workforce pool
    const guard = await this.workforceService.findById(pscId, dto.guardId);

    // 2. Enforce Deployment Eligibility Rule (Step 9 lines 306-307)
    if (!guard.isEligibleForDeployment) {
      throw new BadRequestException(
        `Cannot assign guard: ${guard.firstName} ${guard.lastName} (${guard.employeeReferenceNumber}) is not eligible for deployment. Reasons: ${guard.ineligibilityReasons.join('; ')}`,
      );
    }

    const newStart = new Date(dto.shiftStartTime);
    const newEnd = new Date(dto.shiftEndTime);

    if (newStart >= newEnd) {
      throw new BadRequestException('Shift start time must be strictly before shift end time');
    }

    // 3. Collision & Double-Booking Detection (Step 9 line 309)
    if (this.prisma?.isDbConnected) {
      try {
        const collision = await this.prisma.pscRosterShift.findFirst({
          where: {
            pscId,
            guardId: dto.guardId,
            shiftStatus: { notIn: ['CANCELLED', 'REPLACED'] },
            AND: [
              { shiftStartTime: { lt: newEnd } },
              { shiftEndTime: { gt: newStart } },
            ],
          },
        });
        if (collision) {
          throw new ConflictException(
            `Double-booking collision detected: Guard ${guard.firstName} ${guard.lastName} is already assigned to post '${collision.postName}' at estate '${collision.estateId}' from ${collision.shiftStartTime.toISOString()} to ${collision.shiftEndTime.toISOString()}`,
          );
        }
      } catch (err) {
        if (err instanceof ConflictException) throw err;
      }
    }

    for (const existing of this.assignments.values()) {
      if (
        existing.pscId === pscId &&
        existing.guardId === dto.guardId &&
        existing.assignmentStatus !== AssignmentStatus.REPLACED
      ) {
        const existStart = new Date(existing.shiftStartTime);
        const existEnd = new Date(existing.shiftEndTime);

        // Overlap condition: newStart < existEnd AND newEnd > existStart
        if (newStart < existEnd && newEnd > existStart) {
          throw new ConflictException(
            `Double-booking collision detected: Guard ${guard.firstName} ${guard.lastName} is already assigned to post '${existing.postName}' at estate '${existing.estateId}' from ${existStart.toISOString()} to ${existEnd.toISOString()}`,
          );
        }
      }
    }

    const id = `shift-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const assignment: ShiftAssignment = {
      id,
      pscId,
      estateId: dto.estateId,
      siteId: dto.siteId,
      contractId: dto.contractId,
      postId: dto.postId,
      postName: dto.postName,
      guardId: dto.guardId,
      guardName: `${guard.firstName} ${guard.lastName}`,
      shiftStartTime: newStart,
      shiftEndTime: newEnd,
      assignmentStatus: AssignmentStatus.SCHEDULED,
      isPublished: false,
      patrolScans: [],
      replacementForShiftId: replacementMeta?.replacementForShiftId,
      replacementReason: replacementMeta?.replacementReason,
      notes: dto.notes,
      createdBy: performedBy,
      modifiedBy: performedBy,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.assignments.set(id, assignment);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscRosterShift.create({
          data: {
            id,
            pscId,
            estateId: dto.estateId,
            siteId: dto.siteId,
            contractId: dto.contractId,
            postId: dto.postId,
            postName: dto.postName,
            guardId: dto.guardId,
            shiftStartTime: newStart,
            shiftEndTime: newEnd,
            shiftStatus: 'SCHEDULED',
            replacementForShiftId: replacementMeta?.replacementForShiftId,
            replacementReason: replacementMeta?.replacementReason,
          },
        });
      } catch {
        // Fallback
      }
    }

    return assignment;
  }

  async publishRoster(
    pscId: string,
    dto: PublishRosterDto,
    publishedBy: string = 'supreme.guard@secureforce.ng',
  ): Promise<MasterRosterPeriod> {
    const start = new Date(dto.startDate);
    const end = new Date(dto.endDate);

    let totalRequiredPosts = 4;
    if (this.sitesService) {
      try {
        const site = await this.sitesService.findById(pscId, dto.siteId);
        const computed = site.securityPosts.reduce(
          (sum, post) => sum + (post.requiredGuardsPerShift || 1),
          0,
        );
        if (computed > 0) {
          totalRequiredPosts = computed;
        }
      } catch {
        // Fallback to default 4 when site is not registered locally
      }
    }

    const estateAssignments = await this.listAssignments(pscId, {
      estateId: dto.estateId,
      startDate: dto.startDate,
      endDate: dto.endDate,
    });

    const matching = estateAssignments.filter((a) => a.siteId === dto.siteId);

    matching.forEach((a) => {
      a.isPublished = true;
      a.modifiedBy = publishedBy;
      a.updatedAt = new Date();
      this.assignments.set(a.id, a);
    });

    return {
      estateId: dto.estateId,
      siteId: dto.siteId,
      startDate: start,
      endDate: end,
      totalRequiredPosts,
      totalScheduledAssignments: matching.length,
      uncoveredShiftsCount: Math.max(0, totalRequiredPosts - matching.length),
      isPublished: true,
      assignments: matching,
    };
  }

  private mapPrismaStatus(status: string): AssignmentStatus {
    switch (status) {
      case 'ONGOING':
        return AssignmentStatus.CHECKED_IN;
      case 'COMPLETED':
        return AssignmentStatus.COMPLETED;
      case 'MISSED':
        return AssignmentStatus.NO_SHOW;
      case 'REPLACED':
        return AssignmentStatus.REPLACED;
      default:
        return AssignmentStatus.SCHEDULED;
    }
  }

  async findOverlappingShiftsForGuard(
    pscId: string,
    guardId: string,
    startDate: Date,
    endDate: Date,
  ): Promise<ShiftAssignment[]> {
    const matches = new Map<string, ShiftAssignment>();

    if (this.prisma?.isDbConnected) {
      try {
        const dbShifts = await this.prisma.pscRosterShift.findMany({
          where: {
            pscId,
            guardId,
            shiftStatus: { notIn: ['CANCELLED', 'REPLACED'] },
            AND: [
              { shiftStartTime: { lt: endDate } },
              { shiftEndTime: { gt: startDate } },
            ],
          },
        });
        for (const s of dbShifts) {
          matches.set(s.id, {
            id: s.id,
            pscId: s.pscId,
            estateId: s.estateId,
            siteId: s.siteId,
            contractId: s.contractId,
            postId: s.postId,
            postName: s.postName,
            guardId: s.guardId,
            guardName: s.guardId,
            shiftStartTime: s.shiftStartTime,
            shiftEndTime: s.shiftEndTime,
            assignmentStatus: this.mapPrismaStatus(s.shiftStatus),
            isPublished: true,
            createdBy: 'system',
            modifiedBy: 'system',
            createdAt: s.createdAt,
            updatedAt: s.updatedAt,
          });
        }
      } catch {
        // Fallback to in-memory
      }
    }

    for (const existing of this.assignments.values()) {
      if (
        existing.pscId === pscId &&
        existing.guardId === guardId &&
        existing.assignmentStatus !== AssignmentStatus.REPLACED
      ) {
        const existStart = new Date(existing.shiftStartTime);
        const existEnd = new Date(existing.shiftEndTime);
        if (startDate < existEnd && endDate > existStart && !matches.has(existing.id)) {
          matches.set(existing.id, existing);
        }
      }
    }

    return Array.from(matches.values());
  }

  private mapFromDb(db: any): ShiftAssignment {
    const cached = this.assignments.get(db.id);
    return {
      id: db.id,
      pscId: db.pscId,
      estateId: db.estateId,
      siteId: db.siteId,
      contractId: db.contractId,
      postId: db.postId,
      postName: db.postName,
      guardId: db.guardId,
      guardName: cached?.guardName || `Guard ${db.guardId}`,
      shiftStartTime: db.shiftStartTime,
      shiftEndTime: db.shiftEndTime,
      assignmentStatus:
        cached?.assignmentStatus || this.mapPrismaStatus(db.shiftStatus),
      isPublished: cached?.isPublished ?? true,
      checkInAt: cached?.checkInAt,
      checkOutAt: cached?.checkOutAt,
      handoverNotes: cached?.handoverNotes,
      patrolScans: cached?.patrolScans || [],
      replacementForShiftId: db.replacementForShiftId || undefined,
      replacementReason: db.replacementReason || undefined,
      notes: cached?.notes,
      createdBy: cached?.createdBy || 'supreme.guard@secureforce.ng',
      modifiedBy: cached?.modifiedBy || 'supreme.guard@secureforce.ng',
      createdAt: db.createdAt,
      updatedAt: db.updatedAt,
    };
  }

  async listAssignments(pscId: string, query: QueryRosterDto): Promise<ShiftAssignment[]> {
    if (this.prisma?.isDbConnected) {
      try {
        const where: any = { pscId, shiftStatus: { not: 'CANCELLED' } };
        if (query.estateId) where.estateId = query.estateId;
        if (query.guardId) where.guardId = query.guardId;
        if (query.startDate) {
          where.shiftStartTime = { gte: new Date(query.startDate) };
        }
        if (query.endDate) {
          where.shiftEndTime = { lte: new Date(query.endDate) };
        }
        const dbShifts = await this.prisma.pscRosterShift.findMany({
          where,
          orderBy: { shiftStartTime: 'asc' },
        });
        if (dbShifts.length > 0) {
          return dbShifts.map((s) => this.mapFromDb(s));
        }
      } catch {
        // Fallback
      }
    }

    let list = Array.from(this.assignments.values()).filter((a) => a.pscId === pscId);

    if (query.estateId) {
      list = list.filter((a) => a.estateId === query.estateId);
    }
    if (query.guardId) {
      list = list.filter((a) => a.guardId === query.guardId);
    }
    if (query.startDate) {
      const start = new Date(query.startDate);
      list = list.filter((a) => new Date(a.shiftStartTime) >= start);
    }
    if (query.endDate) {
      const end = new Date(query.endDate);
      list = list.filter((a) => new Date(a.shiftEndTime) <= end);
    }

    return list.sort(
      (a, b) => new Date(a.shiftStartTime).getTime() - new Date(b.shiftStartTime).getTime(),
    );
  }

  async findById(pscId: string, assignmentId: string): Promise<ShiftAssignment> {
    if (this.prisma?.isDbConnected) {
      try {
        const dbShift = await this.prisma.pscRosterShift.findFirst({
          where: { id: assignmentId, pscId },
        });
        if (dbShift) {
          return this.mapFromDb(dbShift);
        }
      } catch {
        // Fallback
      }
    }

    const assignment = this.assignments.get(assignmentId);
    if (!assignment || assignment.pscId !== pscId) {
      throw new NotFoundException(`Shift assignment with ID ${assignmentId} not found`);
    }
    return assignment;
  }

  async checkInShift(
    pscId: string,
    assignmentId: string,
    dto: ShiftCheckInDto,
    performedBy: string = 'guard@secureforce.ng',
  ): Promise<ShiftAssignment> {
    const assignment = await this.findById(pscId, assignmentId);
    const checkInTime = dto.checkInAt ? new Date(dto.checkInAt) : new Date();
    const graceDeadline = new Date(
      new Date(assignment.shiftStartTime).getTime() + 15 * 60 * 1000,
    );

    assignment.assignmentStatus =
      checkInTime > graceDeadline
        ? AssignmentStatus.LATE
        : AssignmentStatus.CHECKED_IN;
    assignment.checkInAt = checkInTime;
    if (dto.notes) {
      assignment.notes = assignment.notes
        ? `${assignment.notes} | Check-in: ${dto.notes}`
        : dto.notes;
    }
    assignment.modifiedBy = performedBy;
    assignment.updatedAt = new Date();
    this.assignments.set(assignmentId, assignment);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscRosterShift.update({
          where: { id: assignmentId },
          data: { shiftStatus: 'ONGOING' },
        });
      } catch {
        // Fallback
      }
    }

    return assignment;
  }

  async recordPatrolScan(
    pscId: string,
    assignmentId: string,
    dto: RecordPatrolScanDto,
    performedBy: string = 'guard@secureforce.ng',
  ): Promise<ShiftAssignment> {
    const assignment = await this.findById(pscId, assignmentId);
    const scan: ShiftPatrolScan = {
      id: `scan-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      checkpointId: dto.checkpointId,
      qrOrNfcCode: dto.qrOrNfcCode,
      locationDescription: dto.locationDescription,
      scannedAt: dto.scannedAt ? new Date(dto.scannedAt) : new Date(),
    };

    assignment.patrolScans = [...(assignment.patrolScans || []), scan];
    assignment.modifiedBy = performedBy;
    assignment.updatedAt = new Date();
    this.assignments.set(assignmentId, assignment);
    return assignment;
  }

  async checkOutShift(
    pscId: string,
    assignmentId: string,
    dto: ShiftCheckOutDto,
    performedBy: string = 'guard@secureforce.ng',
  ): Promise<ShiftAssignment> {
    const assignment = await this.findById(pscId, assignmentId);
    assignment.assignmentStatus = AssignmentStatus.COMPLETED;
    assignment.checkOutAt = dto.checkOutAt ? new Date(dto.checkOutAt) : new Date();
    assignment.handoverNotes = dto.handoverNotes;
    assignment.modifiedBy = performedBy;
    assignment.updatedAt = new Date();
    this.assignments.set(assignmentId, assignment);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscRosterShift.update({
          where: { id: assignmentId },
          data: { shiftStatus: 'COMPLETED' },
        });
      } catch {
        // Fallback
      }
    }

    return assignment;
  }

  async flagNoShow(
    pscId: string,
    assignmentId: string,
    dto: FlagNoShowDto,
    performedBy: string = 'supreme.guard@secureforce.ng',
  ): Promise<ShiftAssignment> {
    const assignment = await this.findById(pscId, assignmentId);
    assignment.assignmentStatus = AssignmentStatus.NO_SHOW;
    if (dto.reason) {
      assignment.notes = assignment.notes
        ? `${assignment.notes} | No-show: ${dto.reason}`
        : `No-show: ${dto.reason}`;
    }
    assignment.modifiedBy = performedBy;
    assignment.updatedAt = new Date();
    this.assignments.set(assignmentId, assignment);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscRosterShift.update({
          where: { id: assignmentId },
          data: { shiftStatus: 'MISSED' },
        });
      } catch {
        // Fallback
      }
    }

    return assignment;
  }

  async markShiftReplaced(
    pscId: string,
    assignmentId: string,
    replacementGuardName: string,
    reason?: string,
    dispatcher: string = 'supreme.guard@secureforce.ng',
  ): Promise<ShiftAssignment> {
    const original = await this.findById(pscId, assignmentId);
    original.assignmentStatus = AssignmentStatus.REPLACED;
    original.notes = original.notes
      ? `${original.notes} | Replaced by ${replacementGuardName} (${reason || 'Emergency standby dispatch'})`
      : `Replaced by ${replacementGuardName} (${reason || 'Emergency standby dispatch'})`;
    original.modifiedBy = dispatcher;
    original.updatedAt = new Date();
    this.assignments.set(assignmentId, original);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscRosterShift.update({
          where: { id: assignmentId },
          data: {
            shiftStatus: 'REPLACED',
            replacementReason: reason || 'Emergency standby dispatch',
          },
        });
      } catch {
        // Fallback
      }
    }

    return original;
  }

  async deleteAssignment(pscId: string, assignmentId: string): Promise<void> {
    await this.findById(pscId, assignmentId);
    this.assignments.delete(assignmentId);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscRosterShift.update({
          where: { id: assignmentId },
          data: { shiftStatus: 'CANCELLED' },
        });
      } catch {
        // Fallback
      }
    }
  }
}
