import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../../../common/prisma/prisma.service';
import {
  CreateInspectorFeedbackDto,
  InspectorFeedbackStatus,
  UpdateInspectorFeedbackDto,
} from '../dto/inspector-feedback.dto';

export interface InspectorFeedbackRecord {
  id: string;
  pscId: string;
  inspectorId: string;
  inspectorName: string;
  estateId: string;
  siteId?: string;
  guardId?: string;
  visitDate: Date;
  turnoutScore: number;
  alertnessScore: number;
  postComplianceScore: number;
  observations: string;
  recommendations?: string;
  managementRemarks?: string;
  evidencePhotoUrls: string[];
  requiresFollowUp: boolean;
  status: InspectorFeedbackStatus;
  resolvedBy?: string;
  resolvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class InspectorFeedbackService {
  private readonly items: Map<string, InspectorFeedbackRecord> = new Map();

  constructor(@Optional() private readonly prisma?: PrismaService) {
    const seed: InspectorFeedbackRecord = {
      id: 'inspfb-001',
      pscId: 'psc-secureforce-001',
      inspectorId: 'user-psc-supreme-001',
      inspectorName: 'Commander Musa Danjuma',
      estateId: 'estate-oderasafe',
      siteId: 'site-oderasafe-main',
      guardId: 'guard-001',
      visitDate: new Date('2026-10-20T15:00:00Z'),
      turnoutScore: 5,
      alertnessScore: 5,
      postComplianceScore: 4,
      observations: 'Uniform turnout and visitor register logging verified compliant.',
      recommendations: 'Ensure standby torchlight batteries are checked weekly.',
      evidencePhotoUrls: [],
      requiresFollowUp: false,
      status: InspectorFeedbackStatus.ACKNOWLEDGED,
      createdAt: new Date('2026-10-20T15:10:00Z'),
      updatedAt: new Date('2026-10-20T16:00:00Z'),
    };
    this.items.set(seed.id, seed);
  }

  private mapFromDb(row: any): InspectorFeedbackRecord {
    return {
      id: row.id,
      pscId: row.pscId,
      inspectorId: row.inspectorId,
      inspectorName: row.inspectorName,
      estateId: row.estateId,
      siteId: row.siteId || undefined,
      guardId: row.guardId || undefined,
      visitDate: row.visitDate,
      turnoutScore: row.turnoutScore,
      alertnessScore: row.alertnessScore,
      postComplianceScore: row.postComplianceScore,
      observations: row.observations,
      recommendations: row.recommendations || undefined,
      managementRemarks: row.managementRemarks || undefined,
      evidencePhotoUrls: Array.isArray(row.evidencePhotoUrls)
        ? (row.evidencePhotoUrls as string[])
        : [],
      requiresFollowUp: Boolean(row.requiresFollowUp),
      status: row.status as InspectorFeedbackStatus,
      resolvedBy: row.resolvedBy || undefined,
      resolvedAt: row.resolvedAt || undefined,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  async list(
    pscId: string,
    filters: {
      estateId?: string;
      siteId?: string;
      inspectorId?: string;
      guardId?: string;
      status?: string;
      requiresFollowUp?: boolean;
      from?: string;
      to?: string;
      page?: number;
      limit?: number;
    } = {},
  ) {
    const page = filters.page || 1;
    const limit = filters.limit || 20;

    if (this.prisma?.isDbConnected) {
      const where: Record<string, any> = { pscId };
      if (filters.estateId) where.estateId = filters.estateId;
      if (filters.siteId) where.siteId = filters.siteId;
      if (filters.inspectorId) where.inspectorId = filters.inspectorId;
      if (filters.guardId) where.guardId = filters.guardId;
      if (filters.status) where.status = filters.status;
      if (filters.requiresFollowUp !== undefined) {
        where.requiresFollowUp = filters.requiresFollowUp;
      }
      if (filters.from || filters.to) {
        where.visitDate = {
          ...(filters.from ? { gte: new Date(filters.from) } : {}),
          ...(filters.to ? { lte: new Date(filters.to) } : {}),
        };
      }

      const [rows, total] = await Promise.all([
        this.prisma.pscInspectorFeedback
          .findMany({
            where,
            orderBy: { visitDate: 'desc' },
            skip: (page - 1) * limit,
            take: limit,
          })
          .catch(() => null),
        this.prisma.pscInspectorFeedback.count({ where }).catch(() => null),
      ]);

      if (rows !== null && total !== null) {
        const items = rows.map((r) => {
          const m = this.mapFromDb(r);
          this.items.set(m.id, m);
          return m;
        });
        return {
          items,
          meta: { total, page, limit },
        };
      }
    }

    const merged = new Map<string, InspectorFeedbackRecord>();
    for (const item of this.items.values()) {
      if (item.pscId === pscId && !merged.has(item.id)) {
        merged.set(item.id, item);
      }
    }

    let list = Array.from(merged.values());
    if (filters.estateId)
      list = list.filter((i) => i.estateId === filters.estateId);
    if (filters.siteId) list = list.filter((i) => i.siteId === filters.siteId);
    if (filters.inspectorId)
      list = list.filter((i) => i.inspectorId === filters.inspectorId);
    if (filters.guardId)
      list = list.filter((i) => i.guardId === filters.guardId);
    if (filters.status) list = list.filter((i) => i.status === filters.status);
    if (filters.requiresFollowUp !== undefined) {
      list = list.filter(
        (i) => i.requiresFollowUp === filters.requiresFollowUp,
      );
    }
    if (filters.from) {
      const f = new Date(filters.from);
      list = list.filter((i) => new Date(i.visitDate) >= f);
    }
    if (filters.to) {
      const t = new Date(filters.to);
      list = list.filter((i) => new Date(i.visitDate) <= t);
    }

    list.sort(
      (a, b) =>
        new Date(b.visitDate).getTime() - new Date(a.visitDate).getTime(),
    );

    const total = list.length;
    return {
      items: list.slice((page - 1) * limit, page * limit),
      meta: { total, page, limit },
    };
  }

  async create(
    pscId: string,
    dto: CreateInspectorFeedbackDto,
    inspectorId: string,
    fallbackInspectorName: string,
  ): Promise<InspectorFeedbackRecord> {
    const id = `inspfb-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date();
    const record: InspectorFeedbackRecord = {
      id,
      pscId,
      inspectorId,
      inspectorName: dto.inspectorName || fallbackInspectorName,
      estateId: dto.estateId,
      siteId: dto.siteId,
      guardId: dto.guardId,
      visitDate: new Date(dto.visitDate),
      turnoutScore: dto.turnoutScore,
      alertnessScore: dto.alertnessScore,
      postComplianceScore: dto.postComplianceScore,
      observations: dto.observations,
      recommendations: dto.recommendations,
      evidencePhotoUrls: dto.evidencePhotoUrls || [],
      requiresFollowUp: Boolean(dto.requiresFollowUp),
      status: InspectorFeedbackStatus.SUBMITTED,
      createdAt: now,
      updatedAt: now,
    };

    this.items.set(id, record);
    if (this.prisma?.isDbConnected) {
      await this.prisma.pscInspectorFeedback
        .create({
          data: {
            id,
            pscId,
            inspectorId,
            inspectorName: record.inspectorName,
            estateId: record.estateId,
            siteId: record.siteId ?? null,
            guardId: record.guardId ?? null,
            visitDate: record.visitDate,
            turnoutScore: record.turnoutScore,
            alertnessScore: record.alertnessScore,
            postComplianceScore: record.postComplianceScore,
            observations: record.observations,
            recommendations: record.recommendations ?? null,
            evidencePhotoUrls: record.evidencePhotoUrls as any,
            requiresFollowUp: record.requiresFollowUp,
            status: record.status,
          },
        })
        .catch(() => {});
    }

    return record;
  }

  async findById(pscId: string, id: string): Promise<InspectorFeedbackRecord> {
    const cached = this.items.get(id);
    if (cached && cached.pscId === pscId) return cached;

    if (this.prisma?.isDbConnected) {
      const row = await this.prisma.pscInspectorFeedback
        .findFirst({ where: { id, pscId } })
        .catch(() => null);
      if (row) {
        const mapped = this.mapFromDb(row);
        this.items.set(mapped.id, mapped);
        return mapped;
      }
    }

    throw new NotFoundException(`Inspector feedback ${id} not found`);
  }

  async update(
    pscId: string,
    id: string,
    dto: UpdateInspectorFeedbackDto,
    actorUserId: string,
  ): Promise<InspectorFeedbackRecord> {
    const existing = await this.findById(pscId, id);
    const nextStatus = dto.status ?? existing.status;
    const isClosed =
      nextStatus === InspectorFeedbackStatus.ACTIONED ||
      nextStatus === InspectorFeedbackStatus.CLOSED;

    const updated: InspectorFeedbackRecord = {
      ...existing,
      status: nextStatus,
      managementRemarks: dto.managementRemarks ?? existing.managementRemarks,
      requiresFollowUp:
        dto.requiresFollowUp !== undefined
          ? dto.requiresFollowUp
          : existing.requiresFollowUp,
      resolvedBy: isClosed ? actorUserId : existing.resolvedBy,
      resolvedAt: isClosed ? existing.resolvedAt || new Date() : existing.resolvedAt,
      updatedAt: new Date(),
    };
    this.items.set(id, updated);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscInspectorFeedback
        .update({
          where: { id },
          data: {
            status: updated.status,
            managementRemarks: updated.managementRemarks ?? null,
            requiresFollowUp: updated.requiresFollowUp,
            resolvedBy: updated.resolvedBy ?? null,
            resolvedAt: updated.resolvedAt ?? null,
          },
        })
        .catch(() => {});
    }

    return updated;
  }
}
