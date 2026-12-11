import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../../../common/prisma/prisma.service';
import {
  CreateNdpaBreachDto,
  NdpaBreachSeverity,
  NdpaBreachStatus,
  NdpaChecklistStatus,
  PostTerminationAction,
  UpdateNdpaBreachDto,
  UpdateNdpaChecklistItemDto,
  UpsertNdpaRetentionDto,
} from '../dto/ndpa.dto';

export interface NdpaChecklistItemRecord {
  id: string;
  pscId: string;
  itemKey: string;
  title: string;
  ndpaSectionRef: string;
  status: NdpaChecklistStatus;
  evidenceDocumentUrl?: string;
  dpoNotes?: string;
  lastReviewedAt?: Date;
  nextReviewDue?: Date;
  updatedByUserId?: string;
  updatedAt: Date;
}

export interface NdpaRetentionDecisionRecord {
  id: string;
  pscId: string;
  estateId: string;
  rosterLogsRetentionDays: number;
  incidentLogsRetentionDays: number;
  auditEvidenceRetentionDays: number;
  postTerminationAction: PostTerminationAction;
  gracePeriodDays: number;
  legalHoldActive: boolean;
  decisionRationale?: string;
  decidedByUserId: string;
  decidedAt: Date;
  lastExecutedAt?: Date;
  updatedAt: Date;
}

export interface NdpaBreachRecord {
  id: string;
  pscId: string;
  estateId?: string;
  breachReference: string;
  title: string;
  discoveredAt: Date;
  ndpcNotificationDeadline: Date;
  occurredAt?: Date;
  severity: NdpaBreachSeverity;
  affectedDataCategories: string[];
  estimatedDataSubjectsCount: number;
  description: string;
  rootCause?: string;
  containmentMeasures?: string;
  requiresNdpcNotification: boolean;
  reportedToNdpcAt?: Date;
  ndpcSubmissionRef?: string;
  notifiedEstateAdminAt?: Date;
  status: NdpaBreachStatus;
  createdByUserId: string;
  createdAt: Date;
  updatedAt: Date;
  hoursRemainingTo72h: number;
  is72hWindowBreached: boolean;
}

const STANDARD_NDPA_CONTROLS: ReadonlyArray<{
  itemKey: string;
  title: string;
  ndpaSectionRef: string;
}> = [
  {
    itemKey: 'DPO_DESIGNATION',
    title: 'Data Protection Officer (DPO) Designation & Registration',
    ndpaSectionRef: 'NDPA 2023 s.32',
  },
  {
    itemKey: 'PRIVACY_NOTICE',
    title: 'Clear Privacy Notice for Guards, Visitors & Estate Personnel',
    ndpaSectionRef: 'NDPA 2023 s.27',
  },
  {
    itemKey: 'ESTATE_DPA_AGREEMENTS',
    title: 'Executed Data Processing Agreements (DPAs) with Client Estates',
    ndpaSectionRef: 'NDPA 2023 s.29',
  },
  {
    itemKey: 'GUARD_BIOMETRIC_CONSENT',
    title: 'Explicit Consent for Guard Biometric & NIN Verification Records',
    ndpaSectionRef: 'NDPA 2023 s.25-26 & s.30',
  },
  {
    itemKey: 'ROPA_REGISTER',
    title: 'Record of Processing Activities (RoPA) Maintained & Reviewed',
    ndpaSectionRef: 'NDPA 2023 s.29(2)',
  },
  {
    itemKey: 'ACCESS_GRANT_CONTROLS',
    title: 'Least-Privilege Estate Grant Scoping & Blacklist Enforcement',
    ndpaSectionRef: 'NDPA 2023 s.39',
  },
  {
    itemKey: 'BREACH_RESPONSE_PLAN',
    title: '72-Hour NDPC Personal Data Breach Response & Notification Plan',
    ndpaSectionRef: 'NDPA 2023 s.40',
  },
  {
    itemKey: 'ANNUAL_DPCO_AUDIT',
    title: 'Annual Data Protection Compliance Audit Filing (DPCO)',
    ndpaSectionRef: 'NDPA 2023 s.33 / GAID',
  },
];

export function computeNdpa72hStatus(
  discoveredAt: Date,
  reportedToNdpcAt?: Date,
  requiresNdpcNotification = true,
  now: Date = new Date(),
): {
  ndpcNotificationDeadline: Date;
  hoursRemainingTo72h: number;
  is72hWindowBreached: boolean;
} {
  const deadline = new Date(discoveredAt.getTime() + 72 * 60 * 60 * 1000);
  const referenceTime = reportedToNdpcAt ?? now;
  const diffHours =
    Math.round(((deadline.getTime() - referenceTime.getTime()) / 3600000) * 100) /
    100;
  const isBreached =
    requiresNdpcNotification && referenceTime.getTime() > deadline.getTime();
  return {
    ndpcNotificationDeadline: deadline,
    hoursRemainingTo72h: reportedToNdpcAt ? Math.max(0, diffHours) : diffHours,
    is72hWindowBreached: isBreached,
  };
}

@Injectable()
export class NdpaService {
  private readonly checklistItems: Map<string, NdpaChecklistItemRecord> =
    new Map();
  private readonly retentions: Map<string, NdpaRetentionDecisionRecord> =
    new Map();
  private readonly breaches: Map<string, NdpaBreachRecord> = new Map();

  constructor(@Optional() private readonly prisma?: PrismaService) {}

  private checklistMapKey(pscId: string, itemKey: string): string {
    return `${pscId}::${itemKey}`;
  }

  private retentionMapKey(pscId: string, estateId: string): string {
    return `${pscId}::${estateId}`;
  }

  private enrichBreach(raw: Omit<NdpaBreachRecord, 'hoursRemainingTo72h' | 'is72hWindowBreached'>): NdpaBreachRecord {
    const computed = computeNdpa72hStatus(
      raw.discoveredAt,
      raw.reportedToNdpcAt,
      raw.requiresNdpcNotification,
    );
    return {
      ...raw,
      ndpcNotificationDeadline: computed.ndpcNotificationDeadline,
      hoursRemainingTo72h: computed.hoursRemainingTo72h,
      is72hWindowBreached: computed.is72hWindowBreached,
    };
  }

  private async ensureSeededChecklist(
    pscId: string,
  ): Promise<NdpaChecklistItemRecord[]> {
    const existing = new Map<string, NdpaChecklistItemRecord>();

    if (this.prisma?.isDbConnected) {
      const rows = await this.prisma.pscNdpaChecklistItem
        .findMany({ where: { pscId } })
        .catch(() => []);
      for (const r of rows) {
        const mapped: NdpaChecklistItemRecord = {
          id: r.id,
          pscId: r.pscId,
          itemKey: r.itemKey,
          title: r.title,
          ndpaSectionRef: r.ndpaSectionRef,
          status: r.status as NdpaChecklistStatus,
          evidenceDocumentUrl: r.evidenceDocumentUrl || undefined,
          dpoNotes: r.dpoNotes || undefined,
          lastReviewedAt: r.lastReviewedAt || undefined,
          nextReviewDue: r.nextReviewDue || undefined,
          updatedByUserId: r.updatedByUserId || undefined,
          updatedAt: r.updatedAt,
        };
        existing.set(mapped.itemKey, mapped);
        this.checklistItems.set(
          this.checklistMapKey(pscId, mapped.itemKey),
          mapped,
        );
      }
    }

    const missingRows: NdpaChecklistItemRecord[] = [];

    for (const control of STANDARD_NDPA_CONTROLS) {
      const memKey = this.checklistMapKey(pscId, control.itemKey);
      const inMem = this.checklistItems.get(memKey);
      if (!existing.has(control.itemKey) && inMem) {
        existing.set(control.itemKey, inMem);
        continue;
      }
      if (!existing.has(control.itemKey)) {
        const id = `ndpa-chk-${crypto.randomUUID().slice(0, 10)}`;
        const now = new Date();
        const seeded: NdpaChecklistItemRecord = {
          id,
          pscId,
          itemKey: control.itemKey,
          title: control.title,
          ndpaSectionRef: control.ndpaSectionRef,
          status:
            control.itemKey === 'ACCESS_GRANT_CONTROLS'
              ? NdpaChecklistStatus.COMPLIANT
              : NdpaChecklistStatus.IN_PROGRESS,
          updatedAt: now,
        };
        existing.set(control.itemKey, seeded);
        this.checklistItems.set(memKey, seeded);
        missingRows.push(seeded);
      }
    }

    if (missingRows.length > 0 && this.prisma?.isDbConnected) {
      await this.prisma.pscNdpaChecklistItem
        .createMany({
          data: missingRows.map((seeded) => ({
            id: seeded.id,
            pscId,
            itemKey: seeded.itemKey,
            title: seeded.title,
            ndpaSectionRef: seeded.ndpaSectionRef,
            status: seeded.status,
          })),
          skipDuplicates: true,
        })
        .catch(() => {});
    }

    return STANDARD_NDPA_CONTROLS.map((c) => existing.get(c.itemKey)!);
  }

  async getChecklist(pscId: string) {
    const items = await this.ensureSeededChecklist(pscId);
    const applicable = items.filter(
      (i) => i.status !== NdpaChecklistStatus.NOT_APPLICABLE,
    );
    const compliantCount = applicable.filter(
      (i) => i.status === NdpaChecklistStatus.COMPLIANT,
    ).length;
    const readinessScorePercent =
      applicable.length > 0
        ? Math.round((compliantCount / applicable.length) * 10000) / 100
        : 100;

    return {
      items,
      summary: {
        totalControls: items.length,
        totalApplicableCount: applicable.length,
        compliantCount,
        readinessScorePercent,
      },
    };
  }

  async updateChecklistItem(
    pscId: string,
    itemKey: string,
    dto: UpdateNdpaChecklistItemDto,
    actorUserId: string,
  ): Promise<NdpaChecklistItemRecord> {
    await this.ensureSeededChecklist(pscId);
    const memKey = this.checklistMapKey(pscId, itemKey);
    const existing = this.checklistItems.get(memKey);
    if (!existing) {
      throw new NotFoundException(
        `NDPA checklist item ${itemKey} not found for PSC ${pscId}`,
      );
    }

    const now = new Date();
    const updated: NdpaChecklistItemRecord = {
      ...existing,
      status: dto.status,
      evidenceDocumentUrl:
        dto.evidenceDocumentUrl ?? existing.evidenceDocumentUrl,
      dpoNotes: dto.dpoNotes ?? existing.dpoNotes,
      lastReviewedAt: now,
      nextReviewDue: dto.nextReviewDue
        ? new Date(dto.nextReviewDue)
        : existing.nextReviewDue,
      updatedByUserId: actorUserId,
      updatedAt: now,
    };
    this.checklistItems.set(memKey, updated);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscNdpaChecklistItem
        .update({
          where: { pscId_itemKey: { pscId, itemKey } },
          data: {
            status: updated.status,
            evidenceDocumentUrl: updated.evidenceDocumentUrl ?? null,
            dpoNotes: updated.dpoNotes ?? null,
            lastReviewedAt: now,
            nextReviewDue: updated.nextReviewDue ?? null,
            updatedByUserId: actorUserId,
          },
        })
        .catch(() => {});
    }

    return updated;
  }

  async listRetentions(params: {
    pscId?: string;
    estateId?: string;
  }): Promise<NdpaRetentionDecisionRecord[]> {
    const merged = new Map<string, NdpaRetentionDecisionRecord>();
    if (this.prisma?.isDbConnected) {
      const rows = await this.prisma.pscNdpaRetentionDecision
        .findMany({
          where: {
            ...(params.pscId ? { pscId: params.pscId } : {}),
            ...(params.estateId ? { estateId: params.estateId } : {}),
          },
        })
        .catch(() => []);
      for (const r of rows) {
        const mapped: NdpaRetentionDecisionRecord = {
          id: r.id,
          pscId: r.pscId,
          estateId: r.estateId,
          rosterLogsRetentionDays: r.rosterLogsRetentionDays,
          incidentLogsRetentionDays: r.incidentLogsRetentionDays,
          auditEvidenceRetentionDays: r.auditEvidenceRetentionDays,
          postTerminationAction: r.postTerminationAction as PostTerminationAction,
          gracePeriodDays: r.gracePeriodDays,
          legalHoldActive: Boolean(r.legalHoldActive),
          decisionRationale: r.decisionRationale || undefined,
          decidedByUserId: r.decidedByUserId,
          decidedAt: r.decidedAt,
          lastExecutedAt: r.lastExecutedAt || undefined,
          updatedAt: r.updatedAt,
        };
        merged.set(this.retentionMapKey(mapped.pscId, mapped.estateId), mapped);
        this.retentions.set(
          this.retentionMapKey(mapped.pscId, mapped.estateId),
          mapped,
        );
      }
    }

    for (const r of this.retentions.values()) {
      if (params.pscId && r.pscId !== params.pscId) continue;
      if (params.estateId && r.estateId !== params.estateId) continue;
      const key = this.retentionMapKey(r.pscId, r.estateId);
      if (!merged.has(key)) merged.set(key, r);
    }

    return Array.from(merged.values());
  }

  async getRetentionForEstate(params: {
    pscId?: string;
    estateId: string;
  }): Promise<NdpaRetentionDecisionRecord> {
    const list = await this.listRetentions(params);
    if (list.length > 0) return list[0];

    const pscId = params.pscId || 'psc-secureforce-001';
    const now = new Date();
    return {
      id: `ret-default-${params.estateId}`,
      pscId,
      estateId: params.estateId,
      rosterLogsRetentionDays: 365,
      incidentLogsRetentionDays: 730,
      auditEvidenceRetentionDays: 1095,
      postTerminationAction: PostTerminationAction.ARCHIVE_ENCRYPTED,
      gracePeriodDays: 30,
      legalHoldActive: false,
      decisionRationale: 'Default NDPA 2023 retention policy',
      decidedByUserId: 'system-default',
      decidedAt: now,
      updatedAt: now,
    };
  }

  async upsertRetention(
    pscId: string,
    estateId: string,
    dto: UpsertNdpaRetentionDto,
    decidedByUserId: string,
  ): Promise<NdpaRetentionDecisionRecord> {
    const key = this.retentionMapKey(pscId, estateId);
    const existing = this.retentions.get(key);
    const now = new Date();
    const record: NdpaRetentionDecisionRecord = {
      id: existing?.id || `ret-${crypto.randomUUID().slice(0, 10)}`,
      pscId,
      estateId,
      rosterLogsRetentionDays:
        dto.rosterLogsRetentionDays ?? existing?.rosterLogsRetentionDays ?? 365,
      incidentLogsRetentionDays:
        dto.incidentLogsRetentionDays ??
        existing?.incidentLogsRetentionDays ??
        730,
      auditEvidenceRetentionDays:
        dto.auditEvidenceRetentionDays ??
        existing?.auditEvidenceRetentionDays ??
        1095,
      postTerminationAction:
        dto.postTerminationAction ??
        existing?.postTerminationAction ??
        PostTerminationAction.ARCHIVE_ENCRYPTED,
      gracePeriodDays: dto.gracePeriodDays ?? existing?.gracePeriodDays ?? 30,
      legalHoldActive:
        dto.legalHoldActive ?? existing?.legalHoldActive ?? false,
      decisionRationale: dto.decisionRationale ?? existing?.decisionRationale,
      decidedByUserId,
      decidedAt: now,
      lastExecutedAt: existing?.lastExecutedAt,
      updatedAt: now,
    };

    this.retentions.set(key, record);
    if (this.prisma?.isDbConnected) {
      await this.prisma.pscNdpaRetentionDecision
        .upsert({
          where: { pscId_estateId: { pscId, estateId } },
          update: {
            rosterLogsRetentionDays: record.rosterLogsRetentionDays,
            incidentLogsRetentionDays: record.incidentLogsRetentionDays,
            auditEvidenceRetentionDays: record.auditEvidenceRetentionDays,
            postTerminationAction: record.postTerminationAction,
            gracePeriodDays: record.gracePeriodDays,
            legalHoldActive: record.legalHoldActive,
            decisionRationale: record.decisionRationale ?? null,
            decidedByUserId,
            decidedAt: now,
          },
          create: {
            id: record.id,
            pscId,
            estateId,
            rosterLogsRetentionDays: record.rosterLogsRetentionDays,
            incidentLogsRetentionDays: record.incidentLogsRetentionDays,
            auditEvidenceRetentionDays: record.auditEvidenceRetentionDays,
            postTerminationAction: record.postTerminationAction,
            gracePeriodDays: record.gracePeriodDays,
            legalHoldActive: record.legalHoldActive,
            decisionRationale: record.decisionRationale ?? null,
            decidedByUserId,
            decidedAt: now,
          },
        })
        .catch(() => {});
    }

    return record;
  }

  async listBreaches(pscId: string): Promise<NdpaBreachRecord[]> {
    const merged = new Map<string, NdpaBreachRecord>();
    if (this.prisma?.isDbConnected) {
      const rows = await this.prisma.pscNdpaBreachIncident
        .findMany({ where: { pscId }, orderBy: { discoveredAt: 'desc' } })
        .catch(() => []);
      for (const r of rows) {
        const enriched = this.enrichBreach({
          id: r.id,
          pscId: r.pscId,
          estateId: r.estateId || undefined,
          breachReference: r.breachReference,
          title: r.title,
          discoveredAt: r.discoveredAt,
          ndpcNotificationDeadline: r.ndpcNotificationDeadline,
          occurredAt: r.occurredAt || undefined,
          severity: r.severity as NdpaBreachSeverity,
          affectedDataCategories: Array.isArray(r.affectedDataCategories)
            ? (r.affectedDataCategories as string[])
            : [],
          estimatedDataSubjectsCount: r.estimatedDataSubjectsCount,
          description: r.description,
          rootCause: r.rootCause || undefined,
          containmentMeasures: r.containmentMeasures || undefined,
          requiresNdpcNotification: Boolean(r.requiresNdpcNotification),
          reportedToNdpcAt: r.reportedToNdpcAt || undefined,
          ndpcSubmissionRef: r.ndpcSubmissionRef || undefined,
          notifiedEstateAdminAt: r.notifiedEstateAdminAt || undefined,
          status: r.status as NdpaBreachStatus,
          createdByUserId: r.createdByUserId,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        });
        merged.set(enriched.id, enriched);
        this.breaches.set(enriched.id, enriched);
      }
    }

    for (const b of this.breaches.values()) {
      if (b.pscId === pscId && !merged.has(b.id)) {
        merged.set(b.id, this.enrichBreach(b));
      }
    }

    return Array.from(merged.values()).sort(
      (a, b) => b.discoveredAt.getTime() - a.discoveredAt.getTime(),
    );
  }

  async createBreach(
    pscId: string,
    dto: CreateNdpaBreachDto,
    createdByUserId: string,
  ): Promise<NdpaBreachRecord> {
    const id = `ndpa-br-${crypto.randomUUID().slice(0, 10)}`;
    const discoveredAt = new Date(dto.discoveredAt);
    const requiresNdpc = dto.requiresNdpcNotification ?? true;
    const { ndpcNotificationDeadline } = computeNdpa72hStatus(
      discoveredAt,
      undefined,
      requiresNdpc,
    );
    const now = new Date();
    const breachReference = `NDPA-BR-${now.getUTCFullYear()}-${crypto
      .randomUUID()
      .slice(0, 6)
      .toUpperCase()}`;

    const record = this.enrichBreach({
      id,
      pscId,
      estateId: dto.estateId,
      breachReference,
      title: dto.title,
      discoveredAt,
      ndpcNotificationDeadline,
      occurredAt: dto.occurredAt ? new Date(dto.occurredAt) : undefined,
      severity: dto.severity,
      affectedDataCategories: dto.affectedDataCategories,
      estimatedDataSubjectsCount: dto.estimatedDataSubjectsCount,
      description: dto.description,
      requiresNdpcNotification: requiresNdpc,
      status: NdpaBreachStatus.OPEN,
      createdByUserId,
      createdAt: now,
      updatedAt: now,
    });

    this.breaches.set(id, record);
    if (this.prisma?.isDbConnected) {
      await this.prisma.pscNdpaBreachIncident
        .create({
          data: {
            id,
            pscId,
            estateId: record.estateId ?? null,
            breachReference: record.breachReference,
            title: record.title,
            discoveredAt: record.discoveredAt,
            ndpcNotificationDeadline: record.ndpcNotificationDeadline,
            occurredAt: record.occurredAt ?? null,
            severity: record.severity,
            affectedDataCategories: record.affectedDataCategories as any,
            estimatedDataSubjectsCount: record.estimatedDataSubjectsCount,
            description: record.description,
            requiresNdpcNotification: record.requiresNdpcNotification,
            status: record.status,
            createdByUserId,
          },
        })
        .catch(() => {});
    }

    return record;
  }

  async getBreachById(pscId: string, id: string): Promise<NdpaBreachRecord> {
    const cached = this.breaches.get(id);
    if (cached && cached.pscId === pscId) {
      return this.enrichBreach(cached);
    }

    const all = await this.listBreaches(pscId);
    const match = all.find((b) => b.id === id);
    if (!match) {
      throw new NotFoundException(`NDPA breach incident ${id} not found`);
    }
    return match;
  }

  async updateBreach(
    pscId: string,
    id: string,
    dto: UpdateNdpaBreachDto,
  ): Promise<NdpaBreachRecord> {
    const existing = await this.getBreachById(pscId, id);
    const updated = this.enrichBreach({
      ...existing,
      status: dto.status ?? existing.status,
      rootCause: dto.rootCause ?? existing.rootCause,
      containmentMeasures:
        dto.containmentMeasures ?? existing.containmentMeasures,
      reportedToNdpcAt: dto.reportedToNdpcAt
        ? new Date(dto.reportedToNdpcAt)
        : existing.reportedToNdpcAt,
      ndpcSubmissionRef: dto.ndpcSubmissionRef ?? existing.ndpcSubmissionRef,
      notifiedEstateAdminAt: dto.notifiedEstateAdminAt
        ? new Date(dto.notifiedEstateAdminAt)
        : existing.notifiedEstateAdminAt,
      updatedAt: new Date(),
    });

    this.breaches.set(id, updated);
    if (this.prisma?.isDbConnected) {
      await this.prisma.pscNdpaBreachIncident
        .update({
          where: { id },
          data: {
            status: updated.status,
            rootCause: updated.rootCause ?? null,
            containmentMeasures: updated.containmentMeasures ?? null,
            reportedToNdpcAt: updated.reportedToNdpcAt ?? null,
            ndpcSubmissionRef: updated.ndpcSubmissionRef ?? null,
            notifiedEstateAdminAt: updated.notifiedEstateAdminAt ?? null,
          },
        })
        .catch(() => {});
    }

    return updated;
  }
}
