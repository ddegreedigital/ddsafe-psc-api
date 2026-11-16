import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import {
  SiteAudit,
  CorrectiveActionItem,
} from '../interfaces/audit.interface';
import {
  CreateSiteAuditDto,
  UpdateActionStatusDto,
} from '../dto/audit.dto';

@Injectable()
export class AuditsService {
  private audits: Map<string, SiteAudit> = new Map();

  constructor(@Optional() private readonly prisma?: PrismaService) {
    // Seed initial audit for OderaSafe Estate
    const defaultPscId = 'psc-secureforce-001';
    const seedAudit: SiteAudit = {
      id: 'audit-001',
      pscId: defaultPscId,
      estateId: 'estate-oderasafe',
      siteId: 'site-oderasafe-main',
      auditPeriod: '2026-October',
      auditorName: 'Captain Aliu (PSC Operations Inspector)',
      attendanceScorePercent: 98.0,
      patrolComplianceScorePercent: 94.5,
      findings: 'All posts staffed according to roster. North perimeter gate lock requires replacement.',
      evidencePhotoUrls: ['https://cdn.ddsafe.ng/audits/gate-lock.jpg'],
      correctiveActions: [
        {
          id: 'action-01',
          description: 'Procure heavy-duty padlock for West egress gate',
          assignedToName: 'Site Supervisor',
          deadline: new Date('2026-11-05T00:00:00.000Z'),
          status: 'RESOLVED',
          resolutionNotes: 'New Yale padlock installed',
          resolvedAt: new Date(),
        },
      ],
      outcome: 'COMPLIANT',
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.audits.set(seedAudit.id, seedAudit);
  }

  async createAudit(
    pscId: string,
    dto: CreateSiteAuditDto,
    auditorName: string = 'PSC Operations Auditor',
  ): Promise<SiteAudit> {
    const id = `audit-${Date.now()}`;
    const actions: CorrectiveActionItem[] = dto.correctiveActions.map((ca, idx) => ({
      id: `act-${Date.now()}-${idx + 1}`,
      description: ca.description,
      assignedToName: ca.assignedToName,
      deadline: new Date(ca.deadline),
      status: 'OPEN',
    }));

    const audit: SiteAudit = {
      id,
      pscId,
      estateId: dto.estateId,
      siteId: dto.siteId,
      auditPeriod: dto.auditPeriod,
      auditorName,
      attendanceScorePercent: dto.attendanceScorePercent,
      patrolComplianceScorePercent: dto.patrolComplianceScorePercent,
      findings: dto.findings,
      evidencePhotoUrls: dto.evidencePhotoUrls || [],
      correctiveActions: actions,
      outcome: dto.outcome,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.audits.set(id, audit);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscAudit.create({
          data: {
            id,
            pscId,
            estateId: dto.estateId,
            siteId: dto.siteId,
            auditPeriod: dto.auditPeriod,
            attendanceScorePercent: dto.attendanceScorePercent,
            patrolComplianceScorePercent: dto.patrolComplianceScorePercent,
            findings: dto.findings,
            outcome: dto.outcome,
            correctiveActions: actions as any,
          },
        });
      } catch {
        // Fallback
      }
    }

    return audit;
  }

  private mapFromDb(db: any): SiteAudit {
    return {
      id: db.id,
      pscId: db.pscId,
      estateId: db.estateId,
      siteId: db.siteId,
      auditPeriod: db.auditPeriod,
      auditorName: 'PSC Quality Assurance Inspector',
      attendanceScorePercent: Number(db.attendanceScorePercent),
      patrolComplianceScorePercent: Number(db.patrolComplianceScorePercent),
      findings: db.findings,
      evidencePhotoUrls: [],
      outcome: db.outcome as any,
      correctiveActions: (db.correctiveActions as any) || [],
      createdAt: db.createdAt,
      updatedAt: db.createdAt,
    };
  }

  async listAudits(pscId: string, estateId?: string): Promise<SiteAudit[]> {
    if (this.prisma?.isDbConnected) {
      try {
        const where: any = { pscId };
        if (estateId) where.estateId = estateId;
        const dbAudits = await this.prisma.pscAudit.findMany({
          where,
          orderBy: { createdAt: 'desc' },
        });
        if (dbAudits.length > 0) {
          return dbAudits.map((a) => this.audits.get(a.id) || this.mapFromDb(a));
        }
      } catch {
        // Fallback
      }
    }

    let list = Array.from(this.audits.values()).filter((a) => a.pscId === pscId);
    if (estateId) {
      list = list.filter((a) => a.estateId === estateId);
    }
    return list;
  }

  async findById(pscId: string, auditId: string): Promise<SiteAudit> {
    const cached = this.audits.get(auditId);
    if (cached && cached.pscId === pscId) {
      return cached;
    }

    if (this.prisma?.isDbConnected) {
      try {
        const dbAudit = await this.prisma.pscAudit.findFirst({
          where: { id: auditId, pscId },
        });
        if (dbAudit) {
          const mapped = this.mapFromDb(dbAudit);
          this.audits.set(mapped.id, mapped);
          return mapped;
        }
      } catch {
        // Fallback
      }
    }

    throw new NotFoundException(`Audit with ID ${auditId} not found in this PSC`);
  }

  async updateActionItem(
    pscId: string,
    auditId: string,
    actionId: string,
    dto: UpdateActionStatusDto,
  ): Promise<SiteAudit> {
    const audit = await this.findById(pscId, auditId);
    const action = audit.correctiveActions.find((ca) => ca.id === actionId);

    if (!action) {
      throw new NotFoundException(`Corrective action with ID ${actionId} not found`);
    }

    action.status = dto.status;
    if (dto.resolutionNotes) {
      action.resolutionNotes = dto.resolutionNotes;
    }
    if (dto.status === 'RESOLVED') {
      action.resolvedAt = new Date();
    }

    audit.updatedAt = new Date();
    this.audits.set(auditId, audit);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscAudit.update({
          where: { id: auditId },
          data: {
            correctiveActions: audit.correctiveActions as any,
          },
        });
      } catch {
        // Fallback
      }
    }

    return audit;
  }
}
