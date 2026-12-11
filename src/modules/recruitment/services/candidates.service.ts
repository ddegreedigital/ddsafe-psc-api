import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { EmploymentStatus, VettingStatus } from '../../../common/enums/status.enum';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { WorkforceService } from '../../workforce/services/workforce.service';
import {
  CandidateStage,
  CreateCandidateDto,
  HireCandidateDto,
  MoveCandidateStageDto,
  QueryCandidateDto,
  UpdateCandidateDto,
} from '../dto/candidate.dto';

export interface CandidateStageHistoryEntry {
  fromStage: CandidateStage | null;
  toStage: CandidateStage;
  notes?: string;
  changedBy: string;
  changedAt: string;
}

export interface CandidateRecord {
  id: string;
  pscId: string;
  firstName: string;
  lastName: string;
  email?: string;
  phone: string;
  address: string;
  dateOfBirth?: Date;
  gender?: string;
  stateOfOrigin?: string;
  ninNumber?: string;
  ninVerified: boolean;
  appliedPosition: string;
  source?: string;
  stage: CandidateStage;
  cvDocumentUrl?: string;
  certificateUrls: string[];
  interviewScore?: number;
  medicalFitStatus?: string;
  guarantorDetails?: Record<string, unknown>;
  stageHistory: CandidateStageHistoryEntry[];
  rejectionReason?: string;
  convertedGuardId?: string;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class CandidatesService {
  private readonly candidates: Map<string, CandidateRecord> = new Map();

  constructor(
    private readonly workforceService: WorkforceService,
    @Optional() private readonly prisma?: PrismaService,
  ) {
    const seedCandidate: CandidateRecord = {
      id: 'cand-001',
      pscId: 'psc-secureforce-001',
      firstName: 'Kelechi',
      lastName: 'Nwachukwu',
      email: 'kelechi.nwachukwu@example.com',
      phone: '+2348060001122',
      address: '14 Opebi Road, Ikeja, Lagos',
      gender: 'MALE',
      stateOfOrigin: 'Imo',
      ninNumber: '23456789012',
      ninVerified: true,
      appliedPosition: 'Estate Patrol Guard',
      source: 'Walk-in Recruitment',
      stage: CandidateStage.INTERVIEW,
      certificateUrls: [],
      interviewScore: 86,
      medicalFitStatus: 'FIT',
      guarantorDetails: {
        fullName: 'Chief Chidi Nwachukwu',
        phone: '+2348039991100',
        address: '8 Awolowo Road, Ikoyi, Lagos',
        relationship: 'Uncle',
      },
      stageHistory: [
        {
          fromStage: null,
          toStage: CandidateStage.APPLIED,
          notes: 'Application submitted',
          changedBy: 'hr@secureforce.ng',
          changedAt: new Date('2026-10-15T09:00:00Z').toISOString(),
        },
        {
          fromStage: CandidateStage.APPLIED,
          toStage: CandidateStage.INTERVIEW,
          notes: 'Cleared initial screening and physical aptitude',
          changedBy: 'hr@secureforce.ng',
          changedAt: new Date('2026-10-18T11:30:00Z').toISOString(),
        },
      ],
      createdAt: new Date('2026-10-15T09:00:00Z'),
      updatedAt: new Date('2026-10-18T11:30:00Z'),
    };
    this.candidates.set(seedCandidate.id, seedCandidate);
  }

  private mapFromDb(row: any): CandidateRecord {
    return {
      id: row.id,
      pscId: row.pscId,
      firstName: row.firstName,
      lastName: row.lastName,
      email: row.email || undefined,
      phone: row.phone,
      address: row.address,
      dateOfBirth: row.dateOfBirth || undefined,
      gender: row.gender || undefined,
      stateOfOrigin: row.stateOfOrigin || undefined,
      ninNumber: row.ninNumber || undefined,
      ninVerified: Boolean(row.ninVerified),
      appliedPosition: row.appliedPosition,
      source: row.source || undefined,
      stage: row.stage as CandidateStage,
      cvDocumentUrl: row.cvDocumentUrl || undefined,
      certificateUrls: Array.isArray(row.certificateUrls)
        ? (row.certificateUrls as string[])
        : [],
      interviewScore:
        row.interviewScore !== null && row.interviewScore !== undefined
          ? Number(row.interviewScore)
          : undefined,
      medicalFitStatus: row.medicalFitStatus || undefined,
      guarantorDetails:
        row.guarantorDetails && typeof row.guarantorDetails === 'object'
          ? (row.guarantorDetails as Record<string, unknown>)
          : undefined,
      stageHistory: Array.isArray(row.stageHistory)
        ? (row.stageHistory as CandidateStageHistoryEntry[])
        : [],
      rejectionReason: row.rejectionReason || undefined,
      convertedGuardId: row.convertedGuardId || undefined,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private async loadAllForPsc(pscId: string): Promise<CandidateRecord[]> {
    const merged = new Map<string, CandidateRecord>();
    if (this.prisma?.isDbConnected) {
      try {
        const rows = await this.prisma.pscCandidate.findMany({
          where: { pscId },
          orderBy: { createdAt: 'desc' },
        });
        for (const r of rows) {
          const mapped = this.mapFromDb(r);
          merged.set(mapped.id, mapped);
          this.candidates.set(mapped.id, mapped);
        }
      } catch {
        // Fallback to memory
      }
    }
    for (const c of this.candidates.values()) {
      if (c.pscId === pscId && !merged.has(c.id)) {
        merged.set(c.id, c);
      }
    }
    return Array.from(merged.values()).sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    );
  }

  async listCandidates(pscId: string, query: QueryCandidateDto) {
    const page = query.page || 1;
    const limit = query.limit || 20;

    const stageCounts: Record<string, number> = {};
    for (const stage of Object.values(CandidateStage)) {
      stageCounts[stage] = 0;
    }

    if (this.prisma?.isDbConnected) {
      try {
        const where: Record<string, any> = { pscId };
        if (query.stage) where.stage = query.stage;
        if (query.ninVerified !== undefined) {
          where.ninVerified = query.ninVerified;
        }
        if (query.search) {
          const q = query.search.trim();
          where.OR = [
            { firstName: { contains: q, mode: 'insensitive' } },
            { lastName: { contains: q, mode: 'insensitive' } },
            { phone: { contains: q } },
            { email: { contains: q, mode: 'insensitive' } },
            { appliedPosition: { contains: q, mode: 'insensitive' } },
          ];
        }

        const [rows, total, groupedStages] = await Promise.all([
          this.prisma.pscCandidate.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip: (page - 1) * limit,
            take: limit,
          }),
          this.prisma.pscCandidate.count({ where }),
          this.prisma.pscCandidate.groupBy({
            by: ['stage'],
            where: { pscId },
            _count: { _all: true },
          }),
        ]);

        for (const g of groupedStages) {
          stageCounts[g.stage] = g._count._all;
        }

        const items = rows.map((r) => {
          const mapped = this.mapFromDb(r);
          this.candidates.set(mapped.id, mapped);
          return mapped;
        });

        return {
          items,
          meta: { total, page, limit, stageCounts },
        };
      } catch {
        // Fallback to memory
      }
    }

    const all = await this.loadAllForPsc(pscId);
    for (const c of all) {
      stageCounts[c.stage] = (stageCounts[c.stage] || 0) + 1;
    }

    let filtered = all;
    if (query.stage) {
      filtered = filtered.filter((c) => c.stage === query.stage);
    }
    if (query.ninVerified !== undefined) {
      filtered = filtered.filter((c) => c.ninVerified === query.ninVerified);
    }
    if (query.search) {
      const q = query.search.toLowerCase();
      filtered = filtered.filter(
        (c) =>
          c.firstName.toLowerCase().includes(q) ||
          c.lastName.toLowerCase().includes(q) ||
          c.phone.includes(q) ||
          (c.email || '').toLowerCase().includes(q) ||
          c.appliedPosition.toLowerCase().includes(q),
      );
    }

    const total = filtered.length;
    const items = filtered.slice((page - 1) * limit, page * limit);

    return {
      items,
      meta: { total, page, limit, stageCounts },
    };
  }

  async createCandidate(
    pscId: string,
    dto: CreateCandidateDto,
    actorEmail: string,
  ): Promise<CandidateRecord> {
    const id = `cand-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date();
    const record: CandidateRecord = {
      id,
      pscId,
      firstName: dto.firstName,
      lastName: dto.lastName,
      email: dto.email?.toLowerCase(),
      phone: dto.phone,
      address: dto.address,
      dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : undefined,
      gender: dto.gender,
      stateOfOrigin: dto.stateOfOrigin,
      ninNumber: dto.ninNumber,
      ninVerified: Boolean(dto.ninVerified),
      appliedPosition: dto.appliedPosition,
      source: dto.source,
      stage: CandidateStage.APPLIED,
      cvDocumentUrl: dto.cvDocumentUrl,
      certificateUrls: dto.certificateUrls || [],
      guarantorDetails: dto.guarantorDetails
        ? ({ ...dto.guarantorDetails } as Record<string, unknown>)
        : undefined,
      stageHistory: [
        {
          fromStage: null,
          toStage: CandidateStage.APPLIED,
          notes: 'Candidate application registered',
          changedBy: actorEmail,
          changedAt: now.toISOString(),
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    this.candidates.set(id, record);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscCandidate
        .create({
          data: {
            id,
            pscId,
            firstName: record.firstName,
            lastName: record.lastName,
            email: record.email ?? null,
            phone: record.phone,
            address: record.address,
            dateOfBirth: record.dateOfBirth ?? null,
            gender: record.gender ?? null,
            stateOfOrigin: record.stateOfOrigin ?? null,
            ninNumber: record.ninNumber ?? null,
            ninVerified: record.ninVerified,
            appliedPosition: record.appliedPosition,
            source: record.source ?? null,
            stage: record.stage,
            cvDocumentUrl: record.cvDocumentUrl ?? null,
            certificateUrls: record.certificateUrls as any,
            guarantorDetails: (record.guarantorDetails ?? undefined) as any,
            stageHistory: record.stageHistory as any,
          },
        })
        .catch(() => {});
    }

    return record;
  }

  async findById(pscId: string, candidateId: string): Promise<CandidateRecord> {
    const cached = this.candidates.get(candidateId);
    if (cached && cached.pscId === pscId) {
      return cached;
    }

    if (this.prisma?.isDbConnected) {
      const row = await this.prisma.pscCandidate
        .findFirst({ where: { id: candidateId, pscId } })
        .catch(() => null);
      if (row) {
        const mapped = this.mapFromDb(row);
        this.candidates.set(mapped.id, mapped);
        return mapped;
      }
    }

    throw new NotFoundException(
      `Candidate ${candidateId} not found in PSC ${pscId}`,
    );
  }

  async updateCandidate(
    pscId: string,
    candidateId: string,
    dto: UpdateCandidateDto,
  ): Promise<CandidateRecord> {
    const existing = await this.findById(pscId, candidateId);
    const updated: CandidateRecord = {
      ...existing,
      ...(dto.firstName !== undefined ? { firstName: dto.firstName } : {}),
      ...(dto.lastName !== undefined ? { lastName: dto.lastName } : {}),
      ...(dto.email !== undefined ? { email: dto.email.toLowerCase() } : {}),
      ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
      ...(dto.address !== undefined ? { address: dto.address } : {}),
      ...(dto.ninNumber !== undefined ? { ninNumber: dto.ninNumber } : {}),
      ...(dto.ninVerified !== undefined ? { ninVerified: dto.ninVerified } : {}),
      ...(dto.interviewScore !== undefined
        ? { interviewScore: dto.interviewScore }
        : {}),
      ...(dto.medicalFitStatus !== undefined
        ? { medicalFitStatus: dto.medicalFitStatus }
        : {}),
      ...(dto.cvDocumentUrl !== undefined
        ? { cvDocumentUrl: dto.cvDocumentUrl }
        : {}),
      ...(dto.certificateUrls !== undefined
        ? { certificateUrls: dto.certificateUrls }
        : {}),
      ...(dto.guarantorDetails !== undefined
        ? { guarantorDetails: { ...dto.guarantorDetails } }
        : {}),
      updatedAt: new Date(),
    };

    this.candidates.set(candidateId, updated);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscCandidate
        .update({
          where: { id: candidateId },
          data: {
            firstName: updated.firstName,
            lastName: updated.lastName,
            email: updated.email ?? null,
            phone: updated.phone,
            address: updated.address,
            ninNumber: updated.ninNumber ?? null,
            ninVerified: updated.ninVerified,
            interviewScore: updated.interviewScore ?? null,
            medicalFitStatus: updated.medicalFitStatus ?? null,
            cvDocumentUrl: updated.cvDocumentUrl ?? null,
            certificateUrls: updated.certificateUrls as any,
            guarantorDetails: (updated.guarantorDetails ?? undefined) as any,
          },
        })
        .catch(() => {});
    }

    return updated;
  }

  async moveStage(
    pscId: string,
    candidateId: string,
    dto: MoveCandidateStageDto,
    actorEmail: string,
  ): Promise<CandidateRecord> {
    const existing = await this.findById(pscId, candidateId);

    if (
      existing.stage === CandidateStage.REJECTED ||
      existing.stage === CandidateStage.WITHDRAWN
    ) {
      throw new BadRequestException(
        `Cannot transition candidate out of terminal stage ${existing.stage}`,
      );
    }
    if (existing.stage === CandidateStage.HIRED) {
      throw new BadRequestException('Candidate has already been HIRED');
    }
    if (dto.toStage === CandidateStage.REJECTED && !dto.rejectionReason) {
      throw new BadRequestException(
        'rejectionReason is required when moving candidate to REJECTED',
      );
    }

    const entry: CandidateStageHistoryEntry = {
      fromStage: existing.stage,
      toStage: dto.toStage,
      notes: dto.notes,
      changedBy: actorEmail,
      changedAt: new Date().toISOString(),
    };

    const updated: CandidateRecord = {
      ...existing,
      stage: dto.toStage,
      rejectionReason: dto.rejectionReason ?? existing.rejectionReason,
      stageHistory: [...existing.stageHistory, entry],
      updatedAt: new Date(),
    };

    this.candidates.set(candidateId, updated);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscCandidate
        .update({
          where: { id: candidateId },
          data: {
            stage: updated.stage,
            rejectionReason: updated.rejectionReason ?? null,
            stageHistory: updated.stageHistory as any,
          },
        })
        .catch(() => {});
    }

    return updated;
  }

  async hireAndConvertToGuard(
    pscId: string,
    candidateId: string,
    dto: HireCandidateDto,
    actorEmail: string,
  ) {
    const candidate = await this.findById(pscId, candidateId);

    if (candidate.stage === CandidateStage.REJECTED || candidate.stage === CandidateStage.WITHDRAWN) {
      throw new BadRequestException(
        `Cannot hire candidate in ${candidate.stage} stage`,
      );
    }
    if (candidate.convertedGuardId) {
      throw new BadRequestException(
        `Candidate ${candidateId} was already converted to guard ${candidate.convertedGuardId}`,
      );
    }

    const g = (candidate.guarantorDetails || {}) as Record<string, string>;
    const guard = await this.workforceService.createGuard(pscId, {
      firstName: candidate.firstName,
      lastName: candidate.lastName,
      employeeReferenceNumber: dto.employeeReferenceNumber,
      phone: candidate.phone,
      email: candidate.email,
      address: candidate.address,
      employmentStatus: EmploymentStatus.ACTIVE,
      vettingStatus: candidate.ninVerified
        ? VettingStatus.VETTED
        : VettingStatus.PENDING_VETTING,
      guarantor: {
        fullName: g.fullName || 'Pending Guarantor',
        phone: g.phone || candidate.phone,
        email: g.email,
        address: g.address || candidate.address,
        relationship: g.relationship || 'Relative',
      },
      licence: {
        licenceNumber: dto.licenceNumber,
        issuingAuthority:
          dto.issuingAuthority ||
          'Nigeria Security and Civil Defence Corps (NSCDC)',
        issueDate: dto.licenceIssueDate,
        expiryDate: dto.licenceExpiryDate,
      },
      payroll: dto.basicSalary
        ? {
            basicSalary: dto.basicSalary,
            housingAllowance: dto.housingAllowance ?? 0,
            transportAllowance: dto.transportAllowance ?? 0,
            otherAllowances: 0,
            allowances:
              (dto.housingAllowance ?? 0) + (dto.transportAllowance ?? 0),
            bankName: dto.bankName || 'Pending Bank',
            bankCode: dto.bankCode,
            accountNumber: dto.accountNumber || '0000000000',
            accountName: `${candidate.firstName} ${candidate.lastName}`,
          }
        : undefined,
    });

    const entry: CandidateStageHistoryEntry = {
      fromStage: candidate.stage,
      toStage: CandidateStage.HIRED,
      notes: `Converted to guard ${guard.id} (${guard.employeeReferenceNumber})`,
      changedBy: actorEmail,
      changedAt: new Date().toISOString(),
    };

    const updatedCandidate: CandidateRecord = {
      ...candidate,
      stage: CandidateStage.HIRED,
      convertedGuardId: guard.id,
      stageHistory: [...candidate.stageHistory, entry],
      updatedAt: new Date(),
    };

    this.candidates.set(candidateId, updatedCandidate);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscCandidate
        .update({
          where: { id: candidateId },
          data: {
            stage: CandidateStage.HIRED,
            convertedGuardId: guard.id,
            stageHistory: updatedCandidate.stageHistory as any,
          },
        })
        .catch(() => {});
    }

    return {
      candidate: updatedCandidate,
      guard,
    };
  }
}
