import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { EmploymentStatus } from '../../../common/enums/status.enum';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { RosterService } from '../../roster/services/roster.service';
import { WorkforceService } from '../../workforce/services/workforce.service';
import {
  ApprovalStatus,
  CreateLeaveRequestDto,
  LeaveType,
  QueryLeaveDto,
  ReviewLeaveDto,
} from '../dto/leave.dto';

export interface LeaveRequestRecord {
  id: string;
  pscId: string;
  guardId: string;
  leaveType: LeaveType;
  startDate: Date;
  endDate: Date;
  totalDays: number;
  isPaid: boolean;
  reason: string;
  supportingDocumentUrl?: string;
  status: ApprovalStatus;
  reviewedByUserId?: string;
  reviewNotes?: string;
  reviewedAt?: Date;
  conflictingShiftIds: string[];
  createdAt: Date;
  updatedAt: Date;
}

const DEFAULT_LEAVE_ENTITLEMENTS: Record<LeaveType, number> = {
  [LeaveType.ANNUAL]: 21,
  [LeaveType.SICK]: 12,
  [LeaveType.COMPASSIONATE]: 5,
  [LeaveType.MATERNITY]: 84,
  [LeaveType.PATERNITY]: 14,
  [LeaveType.STUDY]: 10,
  [LeaveType.UNPAID]: 30,
};

@Injectable()
export class LeavesService {
  private readonly leaves: Map<string, LeaveRequestRecord> = new Map();

  constructor(
    private readonly workforceService: WorkforceService,
    private readonly rosterService: RosterService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  private calculateInclusiveDays(start: Date, end: Date): number {
    const startUtc = Date.UTC(
      start.getUTCFullYear(),
      start.getUTCMonth(),
      start.getUTCDate(),
    );
    const endUtc = Date.UTC(
      end.getUTCFullYear(),
      end.getUTCMonth(),
      end.getUTCDate(),
    );
    return Math.floor((endUtc - startUtc) / (24 * 60 * 60 * 1000)) + 1;
  }

  private mapFromDb(row: any): LeaveRequestRecord {
    return {
      id: row.id,
      pscId: row.pscId,
      guardId: row.guardId,
      leaveType: row.leaveType as LeaveType,
      startDate: row.startDate,
      endDate: row.endDate,
      totalDays: row.totalDays,
      isPaid: Boolean(row.isPaid),
      reason: row.reason,
      supportingDocumentUrl: row.supportingDocumentUrl || undefined,
      status: row.status as ApprovalStatus,
      reviewedByUserId: row.reviewedByUserId || undefined,
      reviewNotes: row.reviewNotes || undefined,
      reviewedAt: row.reviewedAt || undefined,
      conflictingShiftIds: Array.isArray(row.conflictingShiftIds)
        ? (row.conflictingShiftIds as string[])
        : [],
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private async loadAllForPsc(pscId: string): Promise<LeaveRequestRecord[]> {
    const merged = new Map<string, LeaveRequestRecord>();
    if (this.prisma?.isDbConnected) {
      try {
        const rows = await this.prisma.pscLeaveRequest.findMany({
          where: { pscId },
          orderBy: { createdAt: 'desc' },
        });
        for (const row of rows) {
          const mapped = this.mapFromDb(row);
          merged.set(mapped.id, mapped);
          this.leaves.set(mapped.id, mapped);
        }
      } catch {
        // Fallback
      }
    }
    for (const item of this.leaves.values()) {
      if (item.pscId === pscId && !merged.has(item.id)) {
        merged.set(item.id, item);
      }
    }
    return Array.from(merged.values()).sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    );
  }

  async listLeaves(
    pscId: string,
    query: QueryLeaveDto,
  ): Promise<LeaveRequestRecord[]> {
    const merged = new Map<string, LeaveRequestRecord>();
    if (this.prisma?.isDbConnected) {
      try {
        const where: Record<string, any> = { pscId };
        if (query.guardId) where.guardId = query.guardId;
        if (query.leaveType) where.leaveType = query.leaveType;
        if (query.status) where.status = query.status;
        if (query.from) where.endDate = { gte: new Date(query.from) };
        if (query.to) where.startDate = { lte: new Date(query.to) };

        const rows = await this.prisma.pscLeaveRequest.findMany({
          where,
          orderBy: { createdAt: 'desc' },
        });
        for (const row of rows) {
          const mapped = this.mapFromDb(row);
          merged.set(mapped.id, mapped);
          this.leaves.set(mapped.id, mapped);
        }
      } catch {
        // Fallback to in-memory
      }
    }

    const fromDate = query.from ? new Date(query.from) : undefined;
    const toDate = query.to ? new Date(query.to) : undefined;
    for (const l of this.leaves.values()) {
      if (l.pscId !== pscId || merged.has(l.id)) continue;
      if (query.guardId && l.guardId !== query.guardId) continue;
      if (query.leaveType && l.leaveType !== query.leaveType) continue;
      if (query.status && l.status !== query.status) continue;
      if (fromDate && new Date(l.endDate) < fromDate) continue;
      if (toDate && new Date(l.startDate) > toDate) continue;
      merged.set(l.id, l);
    }

    return Array.from(merged.values()).sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    );
  }

  async getBalancesForGuard(pscId: string, guardId: string, year?: number) {
    const targetYear = year || new Date().getUTCFullYear();
    let approvedInYear: LeaveRequestRecord[];

    if (this.prisma?.isDbConnected) {
      const yearStart = new Date(Date.UTC(targetYear, 0, 1));
      const nextYearStart = new Date(Date.UTC(targetYear + 1, 0, 1));
      const [, rows] = await Promise.all([
        this.workforceService.findById(pscId, guardId),
        this.prisma.pscLeaveRequest
          .findMany({
            where: {
              pscId,
              guardId,
              status: ApprovalStatus.APPROVED,
              startDate: { gte: yearStart, lt: nextYearStart },
            },
          })
          .catch(() => []),
      ]);
      approvedInYear = rows.map((r) => this.mapFromDb(r));
    } else {
      await this.workforceService.findById(pscId, guardId);
      const allLeaves = await this.loadAllForPsc(pscId);
      approvedInYear = allLeaves.filter(
        (l) =>
          l.guardId === guardId &&
          l.status === ApprovalStatus.APPROVED &&
          new Date(l.startDate).getUTCFullYear() === targetYear,
      );
    }

    const balances: Record<
      string,
      { entitlementDays: number; takenDays: number; remainingDays: number }
    > = {};

    for (const leaveType of Object.values(LeaveType)) {
      const entitlement = DEFAULT_LEAVE_ENTITLEMENTS[leaveType];
      const taken = approvedInYear
        .filter((l) => l.leaveType === leaveType)
        .reduce((sum, l) => sum + l.totalDays, 0);
      balances[leaveType] = {
        entitlementDays: entitlement,
        takenDays: taken,
        remainingDays: Math.max(0, entitlement - taken),
      };
    }

    return {
      guardId,
      year: targetYear,
      balances,
    };
  }

  async createLeaveRequest(
    pscId: string,
    dto: CreateLeaveRequestDto,
  ): Promise<LeaveRequestRecord> {
    await this.workforceService.findById(pscId, dto.guardId);

    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);
    if (startDate > endDate) {
      throw new BadRequestException(
        'Leave startDate must be on or before endDate',
      );
    }

    const totalDays = this.calculateInclusiveDays(startDate, endDate);
    const windowEnd = new Date(
      Date.UTC(
        endDate.getUTCFullYear(),
        endDate.getUTCMonth(),
        endDate.getUTCDate(),
        23,
        59,
        59,
      ),
    );
    const overlappingShifts =
      await this.rosterService.findOverlappingShiftsForGuard(
        pscId,
        dto.guardId,
        startDate,
        windowEnd,
      );
    const conflictingShiftIds = overlappingShifts.map((s) => s.id);

    const isPaid =
      dto.isPaid !== undefined
        ? dto.isPaid
        : dto.leaveType !== LeaveType.UNPAID;

    const id = `leave-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date();
    const record: LeaveRequestRecord = {
      id,
      pscId,
      guardId: dto.guardId,
      leaveType: dto.leaveType,
      startDate,
      endDate,
      totalDays,
      isPaid,
      reason: dto.reason,
      supportingDocumentUrl: dto.supportingDocumentUrl,
      status: ApprovalStatus.PENDING,
      conflictingShiftIds,
      createdAt: now,
      updatedAt: now,
    };

    this.leaves.set(id, record);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscLeaveRequest
        .create({
          data: {
            id,
            pscId,
            guardId: record.guardId,
            leaveType: record.leaveType,
            startDate: record.startDate,
            endDate: record.endDate,
            totalDays: record.totalDays,
            isPaid: record.isPaid,
            reason: record.reason,
            supportingDocumentUrl: record.supportingDocumentUrl ?? null,
            status: record.status,
            conflictingShiftIds: record.conflictingShiftIds as any,
          },
        })
        .catch(() => {});
    }

    return record;
  }

  async findById(pscId: string, leaveId: string): Promise<LeaveRequestRecord> {
    const cached = this.leaves.get(leaveId);
    if (cached && cached.pscId === pscId) {
      return cached;
    }

    if (this.prisma?.isDbConnected) {
      const row = await this.prisma.pscLeaveRequest
        .findFirst({ where: { id: leaveId, pscId } })
        .catch(() => null);
      if (row) {
        const mapped = this.mapFromDb(row);
        this.leaves.set(mapped.id, mapped);
        return mapped;
      }
    }

    throw new NotFoundException(`Leave request ${leaveId} not found`);
  }

  async approveLeave(
    pscId: string,
    leaveId: string,
    reviewerUserId: string,
    dto: ReviewLeaveDto,
  ): Promise<LeaveRequestRecord> {
    const leave = await this.findById(pscId, leaveId);
    if (leave.status !== ApprovalStatus.PENDING) {
      throw new BadRequestException(
        `Only PENDING leave requests can be approved (current: ${leave.status})`,
      );
    }

    const now = new Date();
    const updated: LeaveRequestRecord = {
      ...leave,
      status: ApprovalStatus.APPROVED,
      reviewedByUserId: reviewerUserId,
      reviewNotes: dto.reviewNotes,
      reviewedAt: now,
      updatedAt: now,
    };
    this.leaves.set(leaveId, updated);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscLeaveRequest
        .update({
          where: { id: leaveId },
          data: {
            status: ApprovalStatus.APPROVED,
            reviewedByUserId: reviewerUserId,
            reviewNotes: dto.reviewNotes ?? null,
            reviewedAt: now,
          },
        })
        .catch(() => {});
    }

    // Transition guard to ON_LEAVE if the approved leave window is currently active
    const todayEnd = new Date(
      Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate(),
        23,
        59,
        59,
      ),
    );
    if (leave.startDate <= todayEnd && leave.endDate >= new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))) {
      await this.workforceService.updateEmploymentStatus(
        pscId,
        leave.guardId,
        EmploymentStatus.ON_LEAVE,
      );
    }

    return updated;
  }

  async rejectLeave(
    pscId: string,
    leaveId: string,
    reviewerUserId: string,
    dto: ReviewLeaveDto,
  ): Promise<LeaveRequestRecord> {
    const leave = await this.findById(pscId, leaveId);
    if (leave.status !== ApprovalStatus.PENDING) {
      throw new BadRequestException(
        `Only PENDING leave requests can be rejected (current: ${leave.status})`,
      );
    }

    const now = new Date();
    const updated: LeaveRequestRecord = {
      ...leave,
      status: ApprovalStatus.REJECTED,
      reviewedByUserId: reviewerUserId,
      reviewNotes: dto.reviewNotes,
      reviewedAt: now,
      updatedAt: now,
    };
    this.leaves.set(leaveId, updated);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscLeaveRequest
        .update({
          where: { id: leaveId },
          data: {
            status: ApprovalStatus.REJECTED,
            reviewedByUserId: reviewerUserId,
            reviewNotes: dto.reviewNotes ?? null,
            reviewedAt: now,
          },
        })
        .catch(() => {});
    }

    return updated;
  }

  async cancelLeave(
    pscId: string,
    leaveId: string,
    actorUserId: string,
  ): Promise<LeaveRequestRecord> {
    const leave = await this.findById(pscId, leaveId);
    if (
      leave.status === ApprovalStatus.REJECTED ||
      leave.status === ApprovalStatus.CANCELLED
    ) {
      throw new BadRequestException(
        `Leave request is already ${leave.status}`,
      );
    }

    const now = new Date();
    const updated: LeaveRequestRecord = {
      ...leave,
      status: ApprovalStatus.CANCELLED,
      reviewedByUserId: actorUserId,
      reviewedAt: now,
      updatedAt: now,
    };
    this.leaves.set(leaveId, updated);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscLeaveRequest
        .update({
          where: { id: leaveId },
          data: {
            status: ApprovalStatus.CANCELLED,
            reviewedByUserId: actorUserId,
            reviewedAt: now,
          },
        })
        .catch(() => {});
    }

    return updated;
  }

  /**
   * Computes approved unpaid leave days per guard overlapping a `YYYY-MM` period in a single query.
   */
  async getUnpaidLeaveDaysByGuardForPeriod(
    pscId: string,
    period: string,
  ): Promise<Map<string, number>> {
    const [yearStr, monthStr] = period.split('-');
    const year = Number(yearStr);
    const monthIdx = Number(monthStr) - 1;
    const periodStart = Date.UTC(year, monthIdx, 1);
    const periodEnd = Date.UTC(year, monthIdx + 1, 0);

    const all = await this.loadAllForPsc(pscId);
    const result = new Map<string, number>();

    for (const leave of all) {
      if (leave.status !== ApprovalStatus.APPROVED || leave.isPaid) {
        continue;
      }
      const lStart = Date.UTC(
        leave.startDate.getUTCFullYear(),
        leave.startDate.getUTCMonth(),
        leave.startDate.getUTCDate(),
      );
      const lEnd = Date.UTC(
        leave.endDate.getUTCFullYear(),
        leave.endDate.getUTCMonth(),
        leave.endDate.getUTCDate(),
      );
      const overlapStart = Math.max(periodStart, lStart);
      const overlapEnd = Math.min(periodEnd, lEnd);
      if (overlapStart <= overlapEnd) {
        const days =
          Math.floor((overlapEnd - overlapStart) / (24 * 60 * 60 * 1000)) + 1;
        result.set(leave.guardId, (result.get(leave.guardId) || 0) + days);
      }
    }

    return result;
  }

  /**
   * Computes approved unpaid leave days for a guard overlapping a `YYYY-MM` period.
   */
  async getUnpaidLeaveDaysInPeriod(
    pscId: string,
    guardId: string,
    period: string,
  ): Promise<number> {
    const map = await this.getUnpaidLeaveDaysByGuardForPeriod(pscId, period);
    return map.get(guardId) || 0;
  }
}
