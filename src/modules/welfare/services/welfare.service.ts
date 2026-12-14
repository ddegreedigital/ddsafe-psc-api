import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { WorkforceService } from '../../workforce/services/workforce.service';
import {
  ComplaintCategory,
  ComplaintPriority,
  ComplaintStatus,
  CreateMedicalIncidentDto,
  CreateWelfareComplaintDto,
  FitnessToReturn,
  HmoClaimStatus,
  MedicalCaseStatus,
  MedicalSeverity,
  UpdateMedicalIncidentDto,
  UpdateWelfareComplaintDto,
} from '../dto/welfare.dto';

export interface MedicalIncidentRecord {
  id: string;
  pscId: string;
  guardId: string;
  estateId?: string;
  siteId?: string;
  occurredAt: Date;
  injuryOrCondition: string;
  severity: MedicalSeverity;
  isDutyRelated: boolean;
  facilityName?: string;
  treatmentSummary: string;
  daysOffRecommended: number;
  fitnessToReturn: FitnessToReturn;
  hmoOrInsuranceStatus: HmoClaimStatus;
  medicalCostAmount: number;
  documentUrl?: string;
  evidencePhotoUrls: string[];
  status: MedicalCaseStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface WelfareComplaintRecord {
  id: string;
  pscId: string;
  guardId?: string;
  isAnonymous: boolean;
  category: ComplaintCategory;
  priority: ComplaintPriority;
  subject: string;
  description: string;
  evidencePhotoUrls: string[];
  status: ComplaintStatus;
  assignedToUserId?: string;
  resolutionNotes?: string;
  resolvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class WelfareService {
  private readonly medicalIncidents: Map<string, MedicalIncidentRecord> =
    new Map();
  private readonly complaints: Map<string, WelfareComplaintRecord> = new Map();

  constructor(
    private readonly workforceService: WorkforceService,
    @Optional() private readonly prisma?: PrismaService,
  ) {
    const seedMed: MedicalIncidentRecord = {
      id: 'med-001',
      pscId: 'psc-secureforce-001',
      guardId: 'guard-001',
      estateId: 'estate-oderasafe',
      siteId: 'site-oderasafe-main',
      occurredAt: new Date('2026-10-05T10:00:00Z'),
      injuryOrCondition: 'Minor hand abrasion during gate inspection',
      severity: MedicalSeverity.LOW,
      isDutyRelated: true,
      facilityName: 'OderaSafe Estate Clinic',
      treatmentSummary: 'Antiseptic dressing and tetanus booster administered',
      daysOffRecommended: 1,
      fitnessToReturn: FitnessToReturn.FIT,
      hmoOrInsuranceStatus: HmoClaimStatus.REIMBURSED,
      medicalCostAmount: 15000,
      evidencePhotoUrls: [],
      status: MedicalCaseStatus.RECOVERED,
      createdAt: new Date('2026-10-05T10:30:00Z'),
      updatedAt: new Date('2026-10-06T12:00:00Z'),
    };
    this.medicalIncidents.set(seedMed.id, seedMed);

    const seedComplaint: WelfareComplaintRecord = {
      id: 'comp-001',
      pscId: 'psc-secureforce-001',
      guardId: 'guard-001',
      isAnonymous: false,
      category: ComplaintCategory.UNIFORM_EQUIPMENT,
      priority: ComplaintPriority.MEDIUM,
      subject: 'Raincoat replacement request for gate guards',
      description: 'Two raincoats at Main Gate post need replacement before heavy rains.',
      evidencePhotoUrls: [],
      status: ComplaintStatus.OPEN,
      createdAt: new Date('2026-10-12T08:00:00Z'),
      updatedAt: new Date('2026-10-12T08:00:00Z'),
    };
    this.complaints.set(seedComplaint.id, seedComplaint);
  }

  private mapMedicalFromDb(row: any): MedicalIncidentRecord {
    return {
      id: row.id,
      pscId: row.pscId,
      guardId: row.guardId,
      estateId: row.estateId || undefined,
      siteId: row.siteId || undefined,
      occurredAt: row.occurredAt,
      injuryOrCondition: row.injuryOrCondition,
      severity: row.severity as MedicalSeverity,
      isDutyRelated: Boolean(row.isDutyRelated),
      facilityName: row.facilityName || undefined,
      treatmentSummary: row.treatmentSummary,
      daysOffRecommended: row.daysOffRecommended,
      fitnessToReturn: row.fitnessToReturn as FitnessToReturn,
      hmoOrInsuranceStatus: row.hmoOrInsuranceStatus as HmoClaimStatus,
      medicalCostAmount: Number(row.medicalCostAmount),
      documentUrl: row.documentUrl || undefined,
      evidencePhotoUrls: Array.isArray(row.evidencePhotoUrls)
        ? (row.evidencePhotoUrls as string[])
        : [],
      status: row.status as MedicalCaseStatus,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private mapComplaintFromDb(row: any): WelfareComplaintRecord {
    return {
      id: row.id,
      pscId: row.pscId,
      guardId: row.isAnonymous ? undefined : row.guardId || undefined,
      isAnonymous: Boolean(row.isAnonymous),
      category: row.category as ComplaintCategory,
      priority: row.priority as ComplaintPriority,
      subject: row.subject,
      description: row.description,
      evidencePhotoUrls: Array.isArray(row.evidencePhotoUrls)
        ? (row.evidencePhotoUrls as string[])
        : [],
      status: row.status as ComplaintStatus,
      assignedToUserId: row.assignedToUserId || undefined,
      resolutionNotes: row.resolutionNotes || undefined,
      resolvedAt: row.resolvedAt || undefined,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private async loadMedicalForPsc(
    pscId: string,
  ): Promise<MedicalIncidentRecord[]> {
    const merged = new Map<string, MedicalIncidentRecord>();
    if (this.prisma?.isDbConnected) {
      try {
        const rows = await this.prisma.pscMedicalIncident.findMany({
          where: { pscId },
          orderBy: { occurredAt: 'desc' },
        });
        for (const r of rows) {
          const m = this.mapMedicalFromDb(r);
          merged.set(m.id, m);
          this.medicalIncidents.set(m.id, m);
        }
      } catch {
        // Fallback
      }
    }
    for (const item of this.medicalIncidents.values()) {
      if (item.pscId === pscId && !merged.has(item.id)) {
        merged.set(item.id, item);
      }
    }
    return Array.from(merged.values()).sort(
      (a, b) => b.occurredAt.getTime() - a.occurredAt.getTime(),
    );
  }

  private async loadComplaintsForPsc(
    pscId: string,
  ): Promise<WelfareComplaintRecord[]> {
    const merged = new Map<string, WelfareComplaintRecord>();
    if (this.prisma?.isDbConnected) {
      try {
        const rows = await this.prisma.pscWelfareComplaint.findMany({
          where: { pscId },
          orderBy: { createdAt: 'desc' },
        });
        for (const r of rows) {
          const c = this.mapComplaintFromDb(r);
          merged.set(c.id, c);
          this.complaints.set(c.id, c);
        }
      } catch {
        // Fallback
      }
    }
    for (const item of this.complaints.values()) {
      if (item.pscId === pscId && !merged.has(item.id)) {
        merged.set(item.id, item);
      }
    }
    return Array.from(merged.values()).sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    );
  }

  async getSummary(pscId: string) {
    const [medical, complaints] = await Promise.all([
      this.loadMedicalForPsc(pscId),
      this.loadComplaintsForPsc(pscId),
    ]);

    const activeMedicalCases = medical.filter(
      (m) =>
        m.status === MedicalCaseStatus.OPEN ||
        m.status === MedicalCaseStatus.UNDER_TREATMENT,
    ).length;

    const pendingHmoClaims = medical.filter(
      (m) => m.hmoOrInsuranceStatus === HmoClaimStatus.CLAIM_SUBMITTED,
    ).length;

    const totalMedicalSpendNgn = medical.reduce(
      (sum, m) => sum + m.medicalCostAmount,
      0,
    );

    const openComplaints = complaints.filter(
      (c) =>
        c.status === ComplaintStatus.OPEN ||
        c.status === ComplaintStatus.IN_REVIEW ||
        c.status === ComplaintStatus.ESCALATED,
    );

    const complaintsByCategory: Record<string, number> = {};
    for (const cat of Object.values(ComplaintCategory)) {
      complaintsByCategory[cat] = 0;
    }
    for (const c of openComplaints) {
      complaintsByCategory[c.category] =
        (complaintsByCategory[c.category] || 0) + 1;
    }

    return {
      pscId,
      totalMedicalIncidents: medical.length,
      activeMedicalCases,
      pendingHmoClaims,
      totalMedicalSpendNgn,
      totalComplaints: complaints.length,
      openComplaintsCount: openComplaints.length,
      openComplaintsByCategory: complaintsByCategory,
    };
  }

  async listMedicalIncidents(
    pscId: string,
    filters?: { guardId?: string; status?: string },
  ) {
    const merged = new Map<string, MedicalIncidentRecord>();
    if (this.prisma?.isDbConnected) {
      try {
        const where: Record<string, any> = { pscId };
        if (filters?.guardId) where.guardId = filters.guardId;
        if (filters?.status) where.status = filters.status;
        const rows = await this.prisma.pscMedicalIncident.findMany({
          where,
          orderBy: { occurredAt: 'desc' },
        });
        for (const r of rows) {
          const m = this.mapMedicalFromDb(r);
          merged.set(m.id, m);
          this.medicalIncidents.set(m.id, m);
        }
      } catch {
        // Fallback
      }
    }

    for (const m of this.medicalIncidents.values()) {
      if (m.pscId !== pscId || merged.has(m.id)) continue;
      if (filters?.guardId && m.guardId !== filters.guardId) continue;
      if (filters?.status && m.status !== filters.status) continue;
      merged.set(m.id, m);
    }

    return Array.from(merged.values()).sort(
      (a, b) => b.occurredAt.getTime() - a.occurredAt.getTime(),
    );
  }

  async createMedicalIncident(
    pscId: string,
    dto: CreateMedicalIncidentDto,
  ): Promise<MedicalIncidentRecord> {
    await this.workforceService.findById(pscId, dto.guardId);
    const id = `med-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date();
    const record: MedicalIncidentRecord = {
      id,
      pscId,
      guardId: dto.guardId,
      estateId: dto.estateId,
      siteId: dto.siteId,
      occurredAt: new Date(dto.occurredAt),
      injuryOrCondition: dto.injuryOrCondition,
      severity: dto.severity,
      isDutyRelated: dto.isDutyRelated ?? true,
      facilityName: dto.facilityName,
      treatmentSummary: dto.treatmentSummary,
      daysOffRecommended: dto.daysOffRecommended ?? 0,
      fitnessToReturn:
        dto.fitnessToReturn ?? FitnessToReturn.UNFIT_ON_RECOVERY,
      hmoOrInsuranceStatus:
        dto.hmoOrInsuranceStatus ?? HmoClaimStatus.NOT_FILED,
      medicalCostAmount: dto.medicalCostAmount ?? 0,
      documentUrl: dto.documentUrl,
      evidencePhotoUrls: dto.evidencePhotoUrls || [],
      status: MedicalCaseStatus.OPEN,
      createdAt: now,
      updatedAt: now,
    };

    this.medicalIncidents.set(id, record);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscMedicalIncident
        .create({
          data: {
            id,
            pscId,
            guardId: record.guardId,
            estateId: record.estateId ?? null,
            siteId: record.siteId ?? null,
            occurredAt: record.occurredAt,
            injuryOrCondition: record.injuryOrCondition,
            severity: record.severity,
            isDutyRelated: record.isDutyRelated,
            facilityName: record.facilityName ?? null,
            treatmentSummary: record.treatmentSummary,
            daysOffRecommended: record.daysOffRecommended,
            fitnessToReturn: record.fitnessToReturn,
            hmoOrInsuranceStatus: record.hmoOrInsuranceStatus,
            medicalCostAmount: record.medicalCostAmount,
            documentUrl: record.documentUrl ?? null,
            evidencePhotoUrls: record.evidencePhotoUrls as any,
            status: record.status,
          },
        })
        .catch(() => {});
    }

    return record;
  }

  async getMedicalIncident(
    pscId: string,
    id: string,
  ): Promise<MedicalIncidentRecord> {
    const cached = this.medicalIncidents.get(id);
    if (cached && cached.pscId === pscId) return cached;

    if (this.prisma?.isDbConnected) {
      const row = await this.prisma.pscMedicalIncident
        .findFirst({ where: { id, pscId } })
        .catch(() => null);
      if (row) {
        const mapped = this.mapMedicalFromDb(row);
        this.medicalIncidents.set(mapped.id, mapped);
        return mapped;
      }
    }

    throw new NotFoundException(`Medical incident ${id} not found`);
  }

  async updateMedicalIncident(
    pscId: string,
    id: string,
    dto: UpdateMedicalIncidentDto,
  ): Promise<MedicalIncidentRecord> {
    const existing = await this.getMedicalIncident(pscId, id);
    const updated: MedicalIncidentRecord = {
      ...existing,
      ...(dto.fitnessToReturn !== undefined
        ? { fitnessToReturn: dto.fitnessToReturn }
        : {}),
      ...(dto.hmoOrInsuranceStatus !== undefined
        ? { hmoOrInsuranceStatus: dto.hmoOrInsuranceStatus }
        : {}),
      ...(dto.status !== undefined ? { status: dto.status } : {}),
      ...(dto.treatmentSummary !== undefined
        ? { treatmentSummary: dto.treatmentSummary }
        : {}),
      ...(dto.medicalCostAmount !== undefined
        ? { medicalCostAmount: dto.medicalCostAmount }
        : {}),
      ...(dto.documentUrl !== undefined
        ? { documentUrl: dto.documentUrl }
        : {}),
      updatedAt: new Date(),
    };

    this.medicalIncidents.set(id, updated);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscMedicalIncident
        .update({
          where: { id },
          data: {
            fitnessToReturn: updated.fitnessToReturn,
            hmoOrInsuranceStatus: updated.hmoOrInsuranceStatus,
            status: updated.status,
            treatmentSummary: updated.treatmentSummary,
            medicalCostAmount: updated.medicalCostAmount,
            documentUrl: updated.documentUrl ?? null,
          },
        })
        .catch(() => {});
    }

    return updated;
  }

  async listComplaints(
    pscId: string,
    filters?: { category?: string; status?: string; guardId?: string },
  ) {
    const merged = new Map<string, WelfareComplaintRecord>();
    if (this.prisma?.isDbConnected) {
      try {
        const where: Record<string, any> = { pscId };
        if (filters?.category) where.category = filters.category;
        if (filters?.status) where.status = filters.status;
        if (filters?.guardId) where.guardId = filters.guardId;
        const rows = await this.prisma.pscWelfareComplaint.findMany({
          where,
          orderBy: { createdAt: 'desc' },
        });
        for (const r of rows) {
          const c = this.mapComplaintFromDb(r);
          merged.set(c.id, c);
          this.complaints.set(c.id, c);
        }
      } catch {
        // Fallback
      }
    }

    for (const c of this.complaints.values()) {
      if (c.pscId !== pscId || merged.has(c.id)) continue;
      if (filters?.category && c.category !== filters.category) continue;
      if (filters?.status && c.status !== filters.status) continue;
      if (filters?.guardId && c.guardId !== filters.guardId) continue;
      merged.set(c.id, c);
    }

    return Array.from(merged.values()).sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    );
  }

  async createComplaint(
    pscId: string,
    dto: CreateWelfareComplaintDto,
  ): Promise<WelfareComplaintRecord> {
    const isAnonymous = Boolean(dto.isAnonymous);
    if (!isAnonymous && dto.guardId) {
      await this.workforceService.findById(pscId, dto.guardId);
    }

    const id = `comp-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date();
    const record: WelfareComplaintRecord = {
      id,
      pscId,
      guardId: isAnonymous ? undefined : dto.guardId,
      isAnonymous,
      category: dto.category,
      priority: dto.priority ?? ComplaintPriority.MEDIUM,
      subject: dto.subject,
      description: dto.description,
      evidencePhotoUrls: dto.evidencePhotoUrls || [],
      status: ComplaintStatus.OPEN,
      createdAt: now,
      updatedAt: now,
    };

    this.complaints.set(id, record);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscWelfareComplaint
        .create({
          data: {
            id,
            pscId,
            guardId: record.guardId ?? null,
            isAnonymous: record.isAnonymous,
            category: record.category,
            priority: record.priority,
            subject: record.subject,
            description: record.description,
            evidencePhotoUrls: record.evidencePhotoUrls as any,
            status: record.status,
          },
        })
        .catch(() => {});
    }

    return record;
  }

  async getComplaint(
    pscId: string,
    id: string,
  ): Promise<WelfareComplaintRecord> {
    const cached = this.complaints.get(id);
    if (cached && cached.pscId === pscId) return cached;

    if (this.prisma?.isDbConnected) {
      const row = await this.prisma.pscWelfareComplaint
        .findFirst({ where: { id, pscId } })
        .catch(() => null);
      if (row) {
        const mapped = this.mapComplaintFromDb(row);
        this.complaints.set(mapped.id, mapped);
        return mapped;
      }
    }

    throw new NotFoundException(`Welfare complaint ${id} not found`);
  }

  async updateComplaint(
    pscId: string,
    id: string,
    dto: UpdateWelfareComplaintDto,
  ): Promise<WelfareComplaintRecord> {
    const existing = await this.getComplaint(pscId, id);
    const nextStatus = dto.status ?? existing.status;
    const isResolved =
      nextStatus === ComplaintStatus.RESOLVED ||
      nextStatus === ComplaintStatus.CLOSED;

    const updated: WelfareComplaintRecord = {
      ...existing,
      ...(dto.status !== undefined ? { status: dto.status } : {}),
      ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
      ...(dto.assignedToUserId !== undefined
        ? { assignedToUserId: dto.assignedToUserId }
        : {}),
      ...(dto.resolutionNotes !== undefined
        ? { resolutionNotes: dto.resolutionNotes }
        : {}),
      resolvedAt: isResolved
        ? existing.resolvedAt || new Date()
        : existing.resolvedAt,
      updatedAt: new Date(),
    };

    this.complaints.set(id, updated);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscWelfareComplaint
        .update({
          where: { id },
          data: {
            status: updated.status,
            priority: updated.priority,
            assignedToUserId: updated.assignedToUserId ?? null,
            resolutionNotes: updated.resolutionNotes ?? null,
            resolvedAt: updated.resolvedAt ?? null,
          },
        })
        .catch(() => {});
    }

    return updated;
  }
}
