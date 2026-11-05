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
  MasterRosterPeriod,
} from '../interfaces/roster.interface';
import {
  CreateShiftAssignmentDto,
  PublishRosterDto,
  QueryRosterDto,
} from '../dto/create-shift-assignment.dto';
import { WorkforceService } from '../../workforce/services/workforce.service';
import { AssignmentStatus } from '../../../common/enums/status.enum';

@Injectable()
export class RosterService {
  private assignments: Map<string, ShiftAssignment> = new Map();

  constructor(
    private readonly workforceService: WorkforceService,
    @Optional() private readonly prisma?: PrismaService,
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
            shiftStatus: { not: 'CANCELLED' },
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

    const id = `shift-${Date.now()}`;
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

    const matching = Array.from(this.assignments.values()).filter(
      (a) =>
        a.pscId === pscId &&
        a.estateId === dto.estateId &&
        a.siteId === dto.siteId &&
        new Date(a.shiftStartTime) >= start &&
        new Date(a.shiftEndTime) <= end,
    );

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
      totalRequiredPosts: 4,
      totalScheduledAssignments: matching.length,
      uncoveredShiftsCount: Math.max(0, 4 - matching.length),
      isPublished: true,
      assignments: matching,
    };
  }

  private mapFromDb(db: any): ShiftAssignment {
    return {
      id: db.id,
      pscId: db.pscId,
      estateId: db.estateId,
      siteId: db.siteId,
      contractId: db.contractId,
      postId: db.postId,
      postName: db.postName,
      guardId: db.guardId,
      guardName: `Guard ${db.guardId}`,
      shiftStartTime: db.shiftStartTime,
      shiftEndTime: db.shiftEndTime,
      assignmentStatus: (db.shiftStatus as AssignmentStatus) || AssignmentStatus.SCHEDULED,
      isPublished: true,
      createdBy: 'supreme.guard@secureforce.ng',
      modifiedBy: 'supreme.guard@secureforce.ng',
      createdAt: db.createdAt,
      updatedAt: db.updatedAt,
    };
  }

  async listAssignments(pscId: string, query: QueryRosterDto): Promise<ShiftAssignment[]> {
    if (this.prisma?.isDbConnected) {
      try {
        const where: any = { pscId };
        if (query.estateId) where.estateId = query.estateId;
        if (query.guardId) where.guardId = query.guardId;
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

  async deleteAssignment(pscId: string, assignmentId: string): Promise<void> {
    const assignment = await this.findById(pscId, assignmentId);
    this.assignments.delete(assignmentId);
  }
}
