import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { AuditsService } from '../../audits/services/audits.service';
import { ContractsService } from '../../contracts/services/contracts.service';
import { Contract } from '../../contracts/interfaces/contract.interface';
import {
  CreateSlaBreachDto,
  PatchSlaPolicyDto,
  SlaBreachSeverity,
  SlaBreachStatus,
  SlaMetricType,
  UpdateSlaBreachDto,
  UpsertSlaPolicyDto,
} from '../dto/sla.dto';

export interface SlaPolicyRecord {
  id: string;
  pscId: string;
  contractId: string;
  estateId: string;
  minAttendanceRatePercent: number;
  incidentResponseTimeMinutes: number;
  patrolCoveragePercent: number;
  maxReliefDispatchMinutes: number;
  penaltyRatePercent: number;
  notes?: string;
  updatedByUserId?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface SlaBreachRecord {
  id: string;
  pscId: string;
  estateId: string;
  contractId: string;
  slaPolicyId?: string;
  metricType: SlaMetricType;
  severity: SlaBreachSeverity;
  targetThreshold: number;
  actualMeasuredValue: number;
  occurredAt: Date;
  description: string;
  rootCause?: string;
  correctiveAction?: string;
  penaltyAmount: number;
  status: SlaBreachStatus;
  resolvedByUserId?: string;
  resolvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class SlaService {
  private readonly policies: Map<string, SlaPolicyRecord> = new Map();
  private readonly breaches: Map<string, SlaBreachRecord> = new Map();

  constructor(
    private readonly contractsService: ContractsService,
    @Optional() private readonly auditsService?: AuditsService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  private mapPolicyFromDb(row: any): SlaPolicyRecord {
    return {
      id: row.id,
      pscId: row.pscId,
      contractId: row.contractId,
      estateId: row.estateId,
      minAttendanceRatePercent: Number(row.minAttendanceRatePercent),
      incidentResponseTimeMinutes: row.incidentResponseTimeMinutes,
      patrolCoveragePercent: Number(row.patrolCoveragePercent),
      maxReliefDispatchMinutes: row.maxReliefDispatchMinutes,
      penaltyRatePercent: Number(row.penaltyRatePercent),
      notes: row.notes || undefined,
      updatedByUserId: row.updatedByUserId || undefined,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private mapBreachFromDb(row: any): SlaBreachRecord {
    return {
      id: row.id,
      pscId: row.pscId,
      estateId: row.estateId,
      contractId: row.contractId,
      slaPolicyId: row.slaPolicyId || undefined,
      metricType: row.metricType as SlaMetricType,
      severity: row.severity as SlaBreachSeverity,
      targetThreshold: Number(row.targetThreshold),
      actualMeasuredValue: Number(row.actualMeasuredValue),
      occurredAt: row.occurredAt,
      description: row.description,
      rootCause: row.rootCause || undefined,
      correctiveAction: row.correctiveAction || undefined,
      penaltyAmount: Number(row.penaltyAmount),
      status: row.status as SlaBreachStatus,
      resolvedByUserId: row.resolvedByUserId || undefined,
      resolvedAt: row.resolvedAt || undefined,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private buildDefaultPolicy(contract: Contract): SlaPolicyRecord {
    const id = `sla-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date();
    const sla = contract.serviceLevelAgreements || ({} as any);
    return {
      id,
      pscId: contract.pscId,
      contractId: contract.id,
      estateId: contract.estateId,
      minAttendanceRatePercent: Number(sla.minAttendanceRatePercent ?? 98.0),
      incidentResponseTimeMinutes: Number(
        sla.incidentResponseTimeMinutes ?? 5,
      ),
      patrolCoveragePercent: Number(sla.patrolCoveragePercent ?? 95.0),
      maxReliefDispatchMinutes: 60,
      penaltyRatePercent: 0,
      createdAt: now,
      updatedAt: now,
    };
  }

  private async ensurePolicyForContract(
    contract: Contract,
  ): Promise<SlaPolicyRecord> {
    for (const p of this.policies.values()) {
      if (p.contractId === contract.id) return p;
    }

    if (this.prisma?.isDbConnected) {
      const existing = await this.prisma.pscSlaPolicy
        .findUnique({ where: { contractId: contract.id } })
        .catch(() => null);
      if (existing) {
        const mapped = this.mapPolicyFromDb(existing);
        this.policies.set(mapped.id, mapped);
        return mapped;
      }
    }

    const hydrated = this.buildDefaultPolicy(contract);
    this.policies.set(hydrated.id, hydrated);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscSlaPolicy
        .create({
          data: {
            id: hydrated.id,
            pscId: hydrated.pscId,
            contractId: hydrated.contractId,
            estateId: hydrated.estateId,
            minAttendanceRatePercent: hydrated.minAttendanceRatePercent,
            incidentResponseTimeMinutes: hydrated.incidentResponseTimeMinutes,
            patrolCoveragePercent: hydrated.patrolCoveragePercent,
            maxReliefDispatchMinutes: hydrated.maxReliefDispatchMinutes,
            penaltyRatePercent: hydrated.penaltyRatePercent,
          },
        })
        .catch(() => {});
    }

    return hydrated;
  }

  async listPolicies(params: {
    pscId?: string;
    estateId?: string;
  }): Promise<SlaPolicyRecord[]> {
    const contracts = params.estateId
      ? await this.contractsService.listContractsByEstate(params.estateId)
      : await this.contractsService.listContracts(
          params.pscId || 'psc-secureforce-001',
        );

    const matchingContracts = contracts.filter((c) => {
      if (params.pscId && c.pscId !== params.pscId) return false;
      if (params.estateId && c.estateId !== params.estateId) return false;
      return true;
    });

    if (matchingContracts.length === 0) {
      return [];
    }

    const policyByContractId = new Map<string, SlaPolicyRecord>();
    const uncachedContractIds: string[] = [];

    for (const c of matchingContracts) {
      let memPolicy: SlaPolicyRecord | undefined;
      for (const p of this.policies.values()) {
        if (p.contractId === c.id) {
          memPolicy = p;
          break;
        }
      }
      if (memPolicy) {
        policyByContractId.set(c.id, memPolicy);
      } else {
        uncachedContractIds.push(c.id);
      }
    }

    if (uncachedContractIds.length > 0 && this.prisma?.isDbConnected) {
      const existingRows = await this.prisma.pscSlaPolicy
        .findMany({
          where: { contractId: { in: uncachedContractIds } },
        })
        .catch(() => []);
      for (const row of existingRows) {
        const mapped = this.mapPolicyFromDb(row);
        this.policies.set(mapped.id, mapped);
        policyByContractId.set(mapped.contractId, mapped);
      }
    }

    const missingToInsert: SlaPolicyRecord[] = [];
    for (const c of matchingContracts) {
      if (!policyByContractId.has(c.id)) {
        const hydrated = this.buildDefaultPolicy(c);
        this.policies.set(hydrated.id, hydrated);
        policyByContractId.set(c.id, hydrated);
        missingToInsert.push(hydrated);
      }
    }

    if (missingToInsert.length > 0 && this.prisma?.isDbConnected) {
      await this.prisma.pscSlaPolicy
        .createMany({
          data: missingToInsert.map((hydrated) => ({
            id: hydrated.id,
            pscId: hydrated.pscId,
            contractId: hydrated.contractId,
            estateId: hydrated.estateId,
            minAttendanceRatePercent: hydrated.minAttendanceRatePercent,
            incidentResponseTimeMinutes: hydrated.incidentResponseTimeMinutes,
            patrolCoveragePercent: hydrated.patrolCoveragePercent,
            maxReliefDispatchMinutes: hydrated.maxReliefDispatchMinutes,
            penaltyRatePercent: hydrated.penaltyRatePercent,
          })),
          skipDuplicates: true,
        })
        .catch(() => {});
    }

    return matchingContracts.map((c) => policyByContractId.get(c.id)!);
  }

  async getPolicyForContract(params: {
    contractId: string;
    pscId?: string;
    estateId?: string;
  }) {
    let contract: Contract | undefined;
    if (params.estateId) {
      const estateContracts = await this.contractsService.listContractsByEstate(
        params.estateId,
      );
      contract = estateContracts.find((c) => c.id === params.contractId);
    } else if (params.pscId) {
      contract = await this.contractsService.findById(
        params.pscId,
        params.contractId,
      );
    }

    if (!contract) {
      throw new NotFoundException(
        `Contract ${params.contractId} not found in scope`,
      );
    }

    const [policy, audits, breaches] = await Promise.all([
      this.ensurePolicyForContract(contract),
      this.auditsService
        ? this.auditsService.listAudits(contract.pscId, contract.estateId)
        : Promise.resolve([]),
      this.listBreaches({
        pscId: contract.pscId,
        contractId: contract.id,
      }),
    ]);
    const latestAudit = audits[0];

    const liveCompliance = {
      latestAttendanceRatePercent: latestAudit?.attendanceScorePercent ?? 100,
      latestPatrolCoveragePercent:
        latestAudit?.patrolComplianceScorePercent ?? 100,
      openBreachesCount: breaches.filter(
        (b) =>
          b.status === SlaBreachStatus.OPEN ||
          b.status === SlaBreachStatus.ACKNOWLEDGED,
      ).length,
      isCompliant:
        (latestAudit?.attendanceScorePercent ?? 100) >=
          policy.minAttendanceRatePercent &&
        (latestAudit?.patrolComplianceScorePercent ?? 100) >=
          policy.patrolCoveragePercent,
    };

    return {
      policy,
      liveCompliance,
    };
  }

  async upsertPolicyByContract(
    pscId: string,
    contractId: string,
    dto: UpsertSlaPolicyDto,
    updatedByUserId: string,
  ): Promise<SlaPolicyRecord> {
    const contract = await this.contractsService.findById(pscId, contractId);
    const existing = await this.ensurePolicyForContract(contract);

    const updated: SlaPolicyRecord = {
      ...existing,
      minAttendanceRatePercent: dto.minAttendanceRatePercent,
      incidentResponseTimeMinutes: dto.incidentResponseTimeMinutes,
      patrolCoveragePercent: dto.patrolCoveragePercent,
      maxReliefDispatchMinutes:
        dto.maxReliefDispatchMinutes ?? existing.maxReliefDispatchMinutes,
      penaltyRatePercent: dto.penaltyRatePercent ?? existing.penaltyRatePercent,
      notes: dto.notes ?? existing.notes,
      updatedByUserId,
      updatedAt: new Date(),
    };
    this.policies.set(existing.id, updated);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscSlaPolicy
        .update({
          where: { id: existing.id },
          data: {
            minAttendanceRatePercent: updated.minAttendanceRatePercent,
            incidentResponseTimeMinutes: updated.incidentResponseTimeMinutes,
            patrolCoveragePercent: updated.patrolCoveragePercent,
            maxReliefDispatchMinutes: updated.maxReliefDispatchMinutes,
            penaltyRatePercent: updated.penaltyRatePercent,
            notes: updated.notes ?? null,
            updatedByUserId,
          },
        })
        .catch(() => {});
    }

    await this.contractsService.updateContractSlaTargets(pscId, contractId, {
      minAttendanceRatePercent: updated.minAttendanceRatePercent,
      incidentResponseTimeMinutes: updated.incidentResponseTimeMinutes,
      patrolCoveragePercent: updated.patrolCoveragePercent,
    });

    return updated;
  }

  async patchPolicyById(
    pscId: string,
    policyId: string,
    dto: PatchSlaPolicyDto,
    updatedByUserId: string,
  ): Promise<SlaPolicyRecord> {
    let existing = this.policies.get(policyId);
    if ((!existing || existing.pscId !== pscId) && this.prisma?.isDbConnected) {
      const row = await this.prisma.pscSlaPolicy
        .findFirst({ where: { id: policyId, pscId } })
        .catch(() => null);
      if (row) existing = this.mapPolicyFromDb(row);
    }
    if (!existing || existing.pscId !== pscId) {
      throw new NotFoundException(`SLA policy ${policyId} not found`);
    }

    return this.upsertPolicyByContract(
      pscId,
      existing.contractId,
      {
        minAttendanceRatePercent:
          dto.minAttendanceRatePercent ?? existing.minAttendanceRatePercent,
        incidentResponseTimeMinutes:
          dto.incidentResponseTimeMinutes ??
          existing.incidentResponseTimeMinutes,
        patrolCoveragePercent:
          dto.patrolCoveragePercent ?? existing.patrolCoveragePercent,
        maxReliefDispatchMinutes:
          dto.maxReliefDispatchMinutes ?? existing.maxReliefDispatchMinutes,
        penaltyRatePercent:
          dto.penaltyRatePercent ?? existing.penaltyRatePercent,
        notes: dto.notes ?? existing.notes,
      },
      updatedByUserId,
    );
  }

  async listBreaches(filters: {
    pscId?: string;
    estateId?: string;
    contractId?: string;
    metricType?: string;
    severity?: string;
    status?: string;
    from?: string;
    to?: string;
  }): Promise<SlaBreachRecord[]> {
    const merged = new Map<string, SlaBreachRecord>();
    if (this.prisma?.isDbConnected) {
      const where: Record<string, any> = {};
      if (filters.pscId) where.pscId = filters.pscId;
      if (filters.estateId) where.estateId = filters.estateId;
      if (filters.contractId) where.contractId = filters.contractId;
      if (filters.metricType) where.metricType = filters.metricType;
      if (filters.severity) where.severity = filters.severity;
      if (filters.status) where.status = filters.status;
      if (filters.from || filters.to) {
        where.occurredAt = {
          ...(filters.from ? { gte: new Date(filters.from) } : {}),
          ...(filters.to ? { lte: new Date(filters.to) } : {}),
        };
      }

      const rows = await this.prisma.pscSlaBreach
        .findMany({
          where,
          orderBy: { occurredAt: 'desc' },
        })
        .catch(() => []);
      for (const r of rows) {
        const m = this.mapBreachFromDb(r);
        merged.set(m.id, m);
        this.breaches.set(m.id, m);
      }
    }

    const fromDate = filters.from ? new Date(filters.from) : undefined;
    const toDate = filters.to ? new Date(filters.to) : undefined;
    for (const b of this.breaches.values()) {
      if (merged.has(b.id)) continue;
      if (filters.pscId && b.pscId !== filters.pscId) continue;
      if (filters.estateId && b.estateId !== filters.estateId) continue;
      if (filters.contractId && b.contractId !== filters.contractId) continue;
      if (filters.metricType && b.metricType !== filters.metricType) continue;
      if (filters.severity && b.severity !== filters.severity) continue;
      if (filters.status && b.status !== filters.status) continue;
      if (fromDate && new Date(b.occurredAt) < fromDate) continue;
      if (toDate && new Date(b.occurredAt) > toDate) continue;
      merged.set(b.id, b);
    }

    return Array.from(merged.values()).sort(
      (a, b) =>
        new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime(),
    );
  }

  async logBreach(
    pscId: string,
    dto: CreateSlaBreachDto,
  ): Promise<SlaBreachRecord> {
    const contract = await this.contractsService.findById(pscId, dto.contractId);
    const policy = await this.ensurePolicyForContract(contract);

    const id = `breach-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date();
    const record: SlaBreachRecord = {
      id,
      pscId,
      estateId: dto.estateId,
      contractId: dto.contractId,
      slaPolicyId: policy.id,
      metricType: dto.metricType,
      severity: dto.severity,
      targetThreshold: dto.targetThreshold,
      actualMeasuredValue: dto.actualMeasuredValue,
      occurredAt: dto.occurredAt ? new Date(dto.occurredAt) : now,
      description: dto.description,
      penaltyAmount: dto.penaltyAmount ?? 0,
      status: SlaBreachStatus.OPEN,
      createdAt: now,
      updatedAt: now,
    };

    this.breaches.set(id, record);
    if (this.prisma?.isDbConnected) {
      await this.prisma.pscSlaBreach
        .create({
          data: {
            id,
            pscId,
            estateId: record.estateId,
            contractId: record.contractId,
            slaPolicyId: policy.id,
            metricType: record.metricType,
            severity: record.severity,
            targetThreshold: record.targetThreshold,
            actualMeasuredValue: record.actualMeasuredValue,
            occurredAt: record.occurredAt,
            description: record.description,
            penaltyAmount: record.penaltyAmount,
            status: record.status,
          },
        })
        .catch(() => {});
    }

    return record;
  }

  async evaluateBreaches(pscId: string) {
    const [policies, allAudits] = await Promise.all([
      this.listPolicies({ pscId }),
      this.auditsService
        ? this.auditsService.listAudits(pscId)
        : Promise.resolve([]),
    ]);

    const latestAuditByEstate = new Map<string, (typeof allAudits)[number]>();
    for (const audit of allAudits) {
      if (!latestAuditByEstate.has(audit.estateId)) {
        latestAuditByEstate.set(audit.estateId, audit);
      }
    }

    const created: SlaBreachRecord[] = [];

    for (const policy of policies) {
      const latest = latestAuditByEstate.get(policy.estateId);
      if (!latest) continue;

      if (latest.attendanceScorePercent < policy.minAttendanceRatePercent) {
        created.push(
          await this.logBreach(pscId, {
            estateId: policy.estateId,
            contractId: policy.contractId,
            metricType: SlaMetricType.ATTENDANCE,
            severity:
              latest.attendanceScorePercent <
              policy.minAttendanceRatePercent - 5
                ? SlaBreachSeverity.CRITICAL
                : SlaBreachSeverity.MAJOR,
            targetThreshold: policy.minAttendanceRatePercent,
            actualMeasuredValue: latest.attendanceScorePercent,
            description: `Audit ${latest.auditPeriod} attendance score (${latest.attendanceScorePercent}%) fell below SLA target (${policy.minAttendanceRatePercent}%)`,
          }),
        );
      }

      if (latest.patrolComplianceScorePercent < policy.patrolCoveragePercent) {
        created.push(
          await this.logBreach(pscId, {
            estateId: policy.estateId,
            contractId: policy.contractId,
            metricType: SlaMetricType.PATROL_COVERAGE,
            severity: SlaBreachSeverity.MAJOR,
            targetThreshold: policy.patrolCoveragePercent,
            actualMeasuredValue: latest.patrolComplianceScorePercent,
            description: `Audit ${latest.auditPeriod} patrol compliance (${latest.patrolComplianceScorePercent}%) fell below SLA target (${policy.patrolCoveragePercent}%)`,
          }),
        );
      }
    }

    return {
      evaluatedPoliciesCount: policies.length,
      flaggedBreachesCount: created.length,
      flaggedBreaches: created,
    };
  }

  async getBreachById(params: {
    id: string;
    pscId?: string;
    estateId?: string;
  }): Promise<SlaBreachRecord> {
    const cached = this.breaches.get(params.id);
    if (
      cached &&
      (!params.pscId || cached.pscId === params.pscId) &&
      (!params.estateId || cached.estateId === params.estateId)
    ) {
      return cached;
    }

    if (this.prisma?.isDbConnected) {
      const row = await this.prisma.pscSlaBreach
        .findFirst({
          where: {
            id: params.id,
            ...(params.pscId ? { pscId: params.pscId } : {}),
            ...(params.estateId ? { estateId: params.estateId } : {}),
          },
        })
        .catch(() => null);
      if (row) {
        const mapped = this.mapBreachFromDb(row);
        this.breaches.set(mapped.id, mapped);
        return mapped;
      }
    }

    throw new NotFoundException(`SLA breach ${params.id} not found`);
  }

  async updateBreach(
    pscId: string,
    id: string,
    dto: UpdateSlaBreachDto,
    actorUserId: string,
  ): Promise<SlaBreachRecord> {
    const existing = await this.getBreachById({ id, pscId });
    const nextStatus = dto.status ?? existing.status;
    const isResolved =
      nextStatus === SlaBreachStatus.REMEDIATED ||
      nextStatus === SlaBreachStatus.WAIVED ||
      nextStatus === SlaBreachStatus.PENALTY_APPLIED;

    const updated: SlaBreachRecord = {
      ...existing,
      status: nextStatus,
      rootCause: dto.rootCause ?? existing.rootCause,
      correctiveAction: dto.correctiveAction ?? existing.correctiveAction,
      penaltyAmount: dto.penaltyAmount ?? existing.penaltyAmount,
      resolvedByUserId: isResolved ? actorUserId : existing.resolvedByUserId,
      resolvedAt: isResolved
        ? existing.resolvedAt || new Date()
        : existing.resolvedAt,
      updatedAt: new Date(),
    };
    this.breaches.set(id, updated);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscSlaBreach
        .update({
          where: { id },
          data: {
            status: updated.status,
            rootCause: updated.rootCause ?? null,
            correctiveAction: updated.correctiveAction ?? null,
            penaltyAmount: updated.penaltyAmount,
            resolvedByUserId: updated.resolvedByUserId ?? null,
            resolvedAt: updated.resolvedAt ?? null,
          },
        })
        .catch(() => {});
    }

    return updated;
  }
}
