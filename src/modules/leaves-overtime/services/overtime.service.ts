import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { WorkforceService } from '../../workforce/services/workforce.service';
import { ApprovalStatus } from '../dto/leave.dto';
import {
  CreateOvertimeRequestDto,
  QueryOvertimeDto,
  ReviewOvertimeDto,
} from '../dto/overtime.dto';

export interface OvertimeRequestRecord {
  id: string;
  pscId: string;
  guardId: string;
  estateId: string;
  siteId?: string;
  rosterShiftId?: string;
  workDate: Date;
  hoursWorked: number;
  rateMultiplier: number;
  hourlyBaseRate: number;
  calculatedAmount: number;
  reason: string;
  status: ApprovalStatus;
  approvedByUserId?: string;
  approvedAt?: Date;
  reviewNotes?: string;
  payrollRunId?: string;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class OvertimeService {
  private readonly overtimeEntries: Map<string, OvertimeRequestRecord> =
    new Map();

  constructor(
    private readonly workforceService: WorkforceService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  private round2(n: number): number {
    return Math.round(n * 100) / 100;
  }

  private mapFromDb(row: any): OvertimeRequestRecord {
    return {
      id: row.id,
      pscId: row.pscId,
      guardId: row.guardId,
      estateId: row.estateId,
      siteId: row.siteId || undefined,
      rosterShiftId: row.rosterShiftId || undefined,
      workDate: row.workDate,
      hoursWorked: Number(row.hoursWorked),
      rateMultiplier: Number(row.rateMultiplier),
      hourlyBaseRate: Number(row.hourlyBaseRate),
      calculatedAmount: Number(row.calculatedAmount),
      reason: row.reason,
      status: row.status as ApprovalStatus,
      approvedByUserId: row.approvedByUserId || undefined,
      approvedAt: row.approvedAt || undefined,
      reviewNotes: row.reviewNotes || undefined,
      payrollRunId: row.payrollRunId || undefined,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private async loadAllForPsc(pscId: string): Promise<OvertimeRequestRecord[]> {
    const merged = new Map<string, OvertimeRequestRecord>();
    if (this.prisma?.isDbConnected) {
      try {
        const rows = await this.prisma.pscOvertimeRequest.findMany({
          where: { pscId },
          orderBy: { createdAt: 'desc' },
        });
        for (const r of rows) {
          const mapped = this.mapFromDb(r);
          merged.set(mapped.id, mapped);
          this.overtimeEntries.set(mapped.id, mapped);
        }
      } catch {
        // Fallback
      }
    }
    for (const item of this.overtimeEntries.values()) {
      if (item.pscId === pscId && !merged.has(item.id)) {
        merged.set(item.id, item);
      }
    }
    return Array.from(merged.values()).sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    );
  }

  async listOvertime(
    pscId: string,
    query: QueryOvertimeDto,
  ): Promise<OvertimeRequestRecord[]> {
    let items = await this.loadAllForPsc(pscId);
    if (query.guardId) {
      items = items.filter((o) => o.guardId === query.guardId);
    }
    if (query.estateId) {
      items = items.filter((o) => o.estateId === query.estateId);
    }
    if (query.status) {
      items = items.filter((o) => o.status === query.status);
    }
    if (query.unpaidOnly) {
      items = items.filter((o) => !o.payrollRunId);
    }
    if (query.period) {
      items = items.filter(
        (o) => o.workDate.toISOString().slice(0, 7) === query.period,
      );
    }
    return items;
  }

  async createOvertime(
    pscId: string,
    dto: CreateOvertimeRequestDto,
  ): Promise<OvertimeRequestRecord> {
    const guard = await this.workforceService.findById(pscId, dto.guardId);
    const derivedHourly =
      guard.payroll?.basicSalary && guard.payroll.basicSalary > 0
        ? this.round2(guard.payroll.basicSalary / 176)
        : 500;
    const hourlyBaseRate =
      dto.hourlyBaseRate !== undefined && dto.hourlyBaseRate > 0
        ? dto.hourlyBaseRate
        : derivedHourly;
    const rateMultiplier = dto.rateMultiplier ?? 1.5;
    const calculatedAmount = this.round2(
      dto.hoursWorked * hourlyBaseRate * rateMultiplier,
    );

    const id = `ot-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date();
    const record: OvertimeRequestRecord = {
      id,
      pscId,
      guardId: dto.guardId,
      estateId: dto.estateId,
      siteId: dto.siteId,
      rosterShiftId: dto.rosterShiftId,
      workDate: new Date(dto.workDate),
      hoursWorked: dto.hoursWorked,
      rateMultiplier,
      hourlyBaseRate,
      calculatedAmount,
      reason: dto.reason,
      status: ApprovalStatus.PENDING,
      createdAt: now,
      updatedAt: now,
    };

    this.overtimeEntries.set(id, record);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscOvertimeRequest
        .create({
          data: {
            id,
            pscId,
            guardId: record.guardId,
            estateId: record.estateId,
            siteId: record.siteId ?? null,
            rosterShiftId: record.rosterShiftId ?? null,
            workDate: record.workDate,
            hoursWorked: record.hoursWorked,
            rateMultiplier: record.rateMultiplier,
            hourlyBaseRate: record.hourlyBaseRate,
            calculatedAmount: record.calculatedAmount,
            reason: record.reason,
            status: record.status,
          },
        })
        .catch(() => {});
    }

    return record;
  }

  async findById(
    pscId: string,
    overtimeId: string,
  ): Promise<OvertimeRequestRecord> {
    const cached = this.overtimeEntries.get(overtimeId);
    if (cached && cached.pscId === pscId) {
      return cached;
    }

    if (this.prisma?.isDbConnected) {
      const row = await this.prisma.pscOvertimeRequest
        .findFirst({ where: { id: overtimeId, pscId } })
        .catch(() => null);
      if (row) {
        const mapped = this.mapFromDb(row);
        this.overtimeEntries.set(mapped.id, mapped);
        return mapped;
      }
    }

    throw new NotFoundException(`Overtime request ${overtimeId} not found`);
  }

  async approveOvertime(
    pscId: string,
    overtimeId: string,
    approverUserId: string,
    dto: ReviewOvertimeDto,
  ): Promise<OvertimeRequestRecord> {
    const item = await this.findById(pscId, overtimeId);
    if (item.status !== ApprovalStatus.PENDING) {
      throw new BadRequestException(
        `Only PENDING overtime requests can be approved (current: ${item.status})`,
      );
    }

    const now = new Date();
    const updated: OvertimeRequestRecord = {
      ...item,
      status: ApprovalStatus.APPROVED,
      approvedByUserId: approverUserId,
      approvedAt: now,
      reviewNotes: dto.reviewNotes,
      updatedAt: now,
    };
    this.overtimeEntries.set(overtimeId, updated);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscOvertimeRequest
        .update({
          where: { id: overtimeId },
          data: {
            status: ApprovalStatus.APPROVED,
            approvedByUserId: approverUserId,
            approvedAt: now,
            reviewNotes: dto.reviewNotes ?? null,
          },
        })
        .catch(() => {});
    }

    return updated;
  }

  async rejectOvertime(
    pscId: string,
    overtimeId: string,
    reviewerUserId: string,
    dto: ReviewOvertimeDto,
  ): Promise<OvertimeRequestRecord> {
    const item = await this.findById(pscId, overtimeId);
    if (item.status !== ApprovalStatus.PENDING) {
      throw new BadRequestException(
        `Only PENDING overtime requests can be rejected (current: ${item.status})`,
      );
    }

    const now = new Date();
    const updated: OvertimeRequestRecord = {
      ...item,
      status: ApprovalStatus.REJECTED,
      approvedByUserId: reviewerUserId,
      approvedAt: now,
      reviewNotes: dto.reviewNotes,
      updatedAt: now,
    };
    this.overtimeEntries.set(overtimeId, updated);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscOvertimeRequest
        .update({
          where: { id: overtimeId },
          data: {
            status: ApprovalStatus.REJECTED,
            approvedByUserId: reviewerUserId,
            approvedAt: now,
            reviewNotes: dto.reviewNotes ?? null,
          },
        })
        .catch(() => {});
    }

    return updated;
  }

  async getApprovedUnattachedOvertimeForPeriod(
    pscId: string,
    period: string,
  ): Promise<OvertimeRequestRecord[]> {
    const all = await this.loadAllForPsc(pscId);
    return all.filter(
      (o) =>
        o.status === ApprovalStatus.APPROVED &&
        !o.payrollRunId &&
        o.workDate.toISOString().slice(0, 7) === period,
    );
  }

  async markAttachedToPayrollRun(
    pscId: string,
    overtimeIds: string[],
    payrollRunId: string,
  ): Promise<void> {
    if (overtimeIds.length === 0) return;

    for (const id of overtimeIds) {
      const existing = this.overtimeEntries.get(id);
      if (existing && existing.pscId === pscId) {
        existing.payrollRunId = payrollRunId;
        existing.updatedAt = new Date();
        this.overtimeEntries.set(id, existing);
      }
    }

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscOvertimeRequest
        .updateMany({
          where: { pscId, id: { in: overtimeIds } },
          data: { payrollRunId },
        })
        .catch(() => {});
    }
  }
}
