import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { Contract } from '../interfaces/contract.interface';
import {
  CreateContractDto,
  RenewContractDto,
  TerminateContractDto,
} from '../dto/create-contract.dto';
import { BillingUnit, ContractStatus, GrantStatus, IncidentStatus } from '../../../common/enums/status.enum';
import { GRANTS_PORT, IGrantsPort } from '../../grants/interfaces/grants-port.interface';
import { ServiceCatalogService } from '../../service-catalog/services/service-catalog.service';
import { IncidentsService } from '../../incidents/services/incidents.service';
import { AuditsService } from '../../audits/services/audits.service';

@Injectable()
export class ContractsService {
  private contracts: Map<string, Contract> = new Map();

  constructor(
    @Inject(GRANTS_PORT) private readonly grantsPort: IGrantsPort,
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly serviceCatalogService?: ServiceCatalogService,
    @Optional() private readonly incidentsService?: IncidentsService,
    @Optional() private readonly auditsService?: AuditsService,
  ) {
    // Seed sample contract for OderaSafe Estate
    const defaultPscId = 'psc-secureforce-001';
    const seedContract: Contract = {
      id: 'contract-oderasafe-001',
      pscId: defaultPscId,
      estateId: 'estate-oderasafe',
      contractReference: 'CNT-ODERA-2026-001',
      startDate: new Date('2026-01-01'),
      endDate: new Date('2027-01-01'),
      requiredGuardHeadcount: 20,
      shiftPatterns: ['DAY_12HR', 'NIGHT_12HR'],
      securityPostRequirements: [
        { postName: 'Main Gate Access Post', headcount: 6 },
        { postName: 'North Gate Access Post', headcount: 4 },
        { postName: 'Perimeter Beat Patrol', headcount: 10 },
      ],
      serviceLevelAgreements: {
        minAttendanceRatePercent: 98.0,
        incidentResponseTimeMinutes: 5,
        patrolCoveragePercent: 95.0,
      },
      serviceCategoryIds: ['srv-001', 'srv-002', 'srv-003'],
      agreedFee: 2450000,
      currency: 'NGN',
      billingMethod: 'PER_DEPLOYED_GUARD',
      billingFrequency: 'MONTHLY',
      contractStatus: ContractStatus.ACTIVE,
      renewalHistory: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.contracts.set(seedContract.id, seedContract);
  }

  async createContract(pscId: string, dto: CreateContractDto): Promise<Contract> {
    if (this.prisma?.isDbConnected) {
      try {
        const existing = await this.prisma.pscContract.findFirst({
          where: { pscId, contractReference: dto.contractReference },
        });
        if (existing) {
          throw new ConflictException(
            `Contract with reference ${dto.contractReference} already exists`,
          );
        }
      } catch (err) {
        if (err instanceof ConflictException) throw err;
      }
    }

    // 1. Prevent duplicate contract reference
    for (const c of this.contracts.values()) {
      if (c.pscId === pscId && c.contractReference === dto.contractReference) {
        throw new ConflictException(
          `Contract with reference ${dto.contractReference} already exists`,
        );
      }
    }

    const start = new Date(dto.startDate);
    const end = new Date(dto.endDate);
    if (start >= end) {
      throw new BadRequestException('Contract start date must be strictly before end date');
    }

    let computedCatalogFee = 0;
    if (this.serviceCatalogService && dto.serviceCategoryIds?.length > 0) {
      const catalog = await this.serviceCatalogService.list(pscId);
      const selected = catalog.filter((cat) =>
        dto.serviceCategoryIds.includes(cat.id),
      );
      for (const cat of selected) {
        if (cat.billingUnit === BillingUnit.FIXED_MONTHLY) {
          computedCatalogFee += cat.unitPrice;
        } else if (cat.billingUnit === BillingUnit.PER_GUARD_PER_SHIFT) {
          computedCatalogFee += cat.unitPrice * dto.requiredGuardHeadcount * 30;
        } else {
          computedCatalogFee += cat.unitPrice * dto.requiredGuardHeadcount;
        }
      }
    }

    const resolvedFee = dto.agreedFee ?? computedCatalogFee;
    if (!resolvedFee || resolvedFee <= 0) {
      throw new BadRequestException(
        'Contract agreedFee must be positive or derivable from selected serviceCategoryIds',
      );
    }

    const id = `contract-${Date.now()}`;
    const newContract: Contract = {
      id,
      pscId,
      estateId: dto.estateId,
      contractReference: dto.contractReference,
      startDate: start,
      endDate: end,
      requiredGuardHeadcount: dto.requiredGuardHeadcount,
      shiftPatterns: dto.shiftPatterns,
      securityPostRequirements: dto.securityPostRequirements,
      serviceLevelAgreements: dto.serviceLevelAgreements,
      serviceCategoryIds: dto.serviceCategoryIds,
      agreedFee: resolvedFee,
      currency: dto.currency || 'NGN',
      billingMethod: dto.billingMethod,
      billingFrequency: dto.billingFrequency,
      // Initial status: PENDING_AUTHORIZATION until Estate Admin grants access
      contractStatus: ContractStatus.PENDING_AUTHORIZATION,
      renewalHistory: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.contracts.set(id, newContract);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscContract.create({
          data: {
            id,
            pscId,
            estateId: dto.estateId,
            contractReference: dto.contractReference,
            startDate: start,
            endDate: end,
            requiredGuardHeadcount: dto.requiredGuardHeadcount,
            shiftPatterns: dto.shiftPatterns as any,
            securityPostRequirements: dto.securityPostRequirements as any,
            serviceLevelAgreements: dto.serviceLevelAgreements as any,
            serviceCategoryIds: dto.serviceCategoryIds as any,
            agreedFee: resolvedFee,
            currency: dto.currency || 'NGN',
            billingMethod: dto.billingMethod,
            billingFrequency: dto.billingFrequency,
            contractStatus: 'PENDING_AUTHORIZATION',
          },
        });
      } catch {
        // Fallback
      }
    }

    return newContract;
  }

  async listContracts(pscId: string, estateId?: string): Promise<Contract[]> {
    if (this.prisma?.isDbConnected) {
      try {
        const where: any = { pscId };
        if (estateId) where.estateId = estateId;
        const dbList = await this.prisma.pscContract.findMany({ where, orderBy: { createdAt: 'desc' } });
        if (dbList.length > 0) {
          return dbList.map((c) => ({
            id: c.id,
            pscId: c.pscId,
            estateId: c.estateId,
            contractReference: c.contractReference,
            startDate: c.startDate,
            endDate: c.endDate,
            requiredGuardHeadcount: c.requiredGuardHeadcount,
            shiftPatterns: c.shiftPatterns as any,
            securityPostRequirements: c.securityPostRequirements as any,
            serviceLevelAgreements: c.serviceLevelAgreements as any,
            serviceCategoryIds: c.serviceCategoryIds as any,
            agreedFee: Number(c.agreedFee),
            currency: c.currency,
            billingMethod: c.billingMethod,
            billingFrequency: c.billingFrequency,
            contractStatus: c.contractStatus as ContractStatus,
            renewalHistory: (c.renewalHistory as any) || [],
            createdAt: c.createdAt,
            updatedAt: c.updatedAt,
          }));
        }
      } catch {
        // Fallback
      }
    }

    let list = Array.from(this.contracts.values()).filter((c) => c.pscId === pscId);
    if (estateId) {
      list = list.filter((c) => c.estateId === estateId);
    }
    return list;
  }

  async findById(pscId: string, contractId: string): Promise<Contract> {
    if (this.prisma?.isDbConnected) {
      try {
        const c = await this.prisma.pscContract.findFirst({
          where: { id: contractId, pscId },
        });
        if (c) {
          return {
            id: c.id,
            pscId: c.pscId,
            estateId: c.estateId,
            contractReference: c.contractReference,
            startDate: c.startDate,
            endDate: c.endDate,
            requiredGuardHeadcount: c.requiredGuardHeadcount,
            shiftPatterns: c.shiftPatterns as any,
            securityPostRequirements: c.securityPostRequirements as any,
            serviceLevelAgreements: c.serviceLevelAgreements as any,
            serviceCategoryIds: c.serviceCategoryIds as any,
            agreedFee: Number(c.agreedFee),
            currency: c.currency,
            billingMethod: c.billingMethod,
            billingFrequency: c.billingFrequency,
            contractStatus: c.contractStatus as ContractStatus,
            renewalHistory: (c.renewalHistory as any) || [],
            createdAt: c.createdAt,
            updatedAt: c.updatedAt,
          };
        }
      } catch {
        // Fallback
      }
    }

    const contract = this.contracts.get(contractId);
    if (!contract || contract.pscId !== pscId) {
      throw new NotFoundException(`Contract with ID ${contractId} not found in this PSC`);
    }
    return contract;
  }

  async renewContract(
    pscId: string,
    contractId: string,
    dto: RenewContractDto,
    renewedBy: string = 'admin@psc.com',
  ): Promise<Contract> {
    const contract = await this.findById(pscId, contractId);
    const newEnd = new Date(dto.newEndDate);

    if (newEnd <= new Date(contract.endDate)) {
      throw new BadRequestException('Renewal end date must be after current contract end date');
    }

    contract.renewalHistory.push({
      previousEndDate: contract.endDate,
      renewedAt: new Date(),
      renewedBy,
    });

    contract.endDate = newEnd;
    if (dto.revisedAgreedFee !== undefined) {
      contract.agreedFee = dto.revisedAgreedFee;
    }
    contract.contractStatus = ContractStatus.ACTIVE;
    contract.updatedAt = new Date();

    this.contracts.set(contractId, contract);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscContract.update({
          where: { id: contractId },
          data: {
            endDate: newEnd,
            agreedFee: contract.agreedFee,
            contractStatus: 'ACTIVE',
            renewalHistory: contract.renewalHistory as any,
          },
        });
      } catch {
        // Fallback
      }
    }

    return contract;
  }

  async listExpiringContracts(
    pscId: string,
    withinDays: number = 30,
  ): Promise<Contract[]> {
    const all = await this.listContracts(pscId);
    const now = new Date();
    const horizon = new Date(now.getTime() + withinDays * 86_400_000);
    return all.filter(
      (c) =>
        c.contractStatus === ContractStatus.ACTIVE &&
        new Date(c.endDate) >= now &&
        new Date(c.endDate) <= horizon,
    );
  }

  async terminateContract(
    pscId: string,
    contractId: string,
    dto: TerminateContractDto,
  ): Promise<Contract> {
    const contract = await this.findById(pscId, contractId);

    let openIncidentsHandedOver = 0;
    let openCorrectiveActionsHandedOver = 0;

    if (this.incidentsService) {
      try {
        const incidents = await this.incidentsService.listIncidents(
          pscId,
          contract.estateId,
        );
        openIncidentsHandedOver = incidents.filter(
          (i) => i.status !== IncidentStatus.RESOLVED,
        ).length;
      } catch {
        // Fallback
      }
    }

    if (this.auditsService) {
      try {
        const audits = await this.auditsService.listAudits(
          pscId,
          contract.estateId,
        );
        openCorrectiveActionsHandedOver = audits.reduce(
          (sum, a) =>
            sum +
            a.correctiveActions.filter((ca) => ca.status !== 'RESOLVED').length,
          0,
        );
      } catch {
        // Fallback
      }
    }

    contract.contractStatus = ContractStatus.TERMINATED;
    contract.terminationReason = dto.terminationReason;
    contract.terminatedAt = dto.effectiveDate ? new Date(dto.effectiveDate) : new Date();
    contract.updatedAt = new Date();

    this.contracts.set(contractId, contract);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscContract.update({
          where: { id: contractId },
          data: {
            contractStatus: 'TERMINATED',
            terminationReason: contract.terminationReason,
            terminatedAt: contract.terminatedAt,
          },
        });
      } catch {
        // Fallback
      }
    }

    // Enforce Rule: Immediately revoke all active estate grants for this contract / estate
    const grants = (await this.grantsPort.listGrantsForPsc(pscId)) || [];
    const relatedGrants = grants.filter(
      (g) =>
        (g.contractId === contractId || g.estateId === contract.estateId) &&
        g.status === GrantStatus.ACTIVE,
    );
    for (const g of relatedGrants) {
      await this.grantsPort.revokeGrant(
        g.id,
        'system-contract-termination',
        `Contract ${contract.contractReference} terminated: ${dto.terminationReason}`,
      );
    }

    contract.handoverSummary = {
      openIncidentsHandedOver,
      openCorrectiveActionsHandedOver,
      grantRevoked: relatedGrants.length > 0,
      handedOverAt: new Date(),
    };
    this.contracts.set(contractId, contract);

    return contract;
  }

  async listContractsByEstate(estateId: string): Promise<Contract[]> {
    const merged = new Map<string, Contract>();
    if (this.prisma?.isDbConnected) {
      try {
        const rows = await this.prisma.pscContract.findMany({
          where: { estateId },
          orderBy: { createdAt: 'desc' },
        });
        for (const r of rows) {
          const mapped: Contract = {
            id: r.id,
            pscId: r.pscId,
            estateId: r.estateId,
            contractReference: r.contractReference,
            startDate: r.startDate,
            endDate: r.endDate,
            requiredGuardHeadcount: r.requiredGuardHeadcount,
            shiftPatterns: (r.shiftPatterns as string[]) || [],
            securityPostRequirements: (r.securityPostRequirements as any[]) || [],
            serviceLevelAgreements: (r.serviceLevelAgreements as any) || {},
            serviceCategoryIds: (r.serviceCategoryIds as string[]) || [],
            agreedFee: Number(r.agreedFee),
            currency: r.currency,
            billingMethod: r.billingMethod,
            billingFrequency: r.billingFrequency,
            contractStatus: r.contractStatus as ContractStatus,
            renewalHistory: (r.renewalHistory as any[]) || [],
            terminationReason: r.terminationReason || undefined,
            terminatedAt: r.terminatedAt || undefined,
            createdAt: r.createdAt,
            updatedAt: r.updatedAt,
          };
          merged.set(mapped.id, mapped);
          this.contracts.set(mapped.id, mapped);
        }
      } catch {
        // Fallback
      }
    }
    for (const c of this.contracts.values()) {
      if (c.estateId === estateId && !merged.has(c.id)) {
        merged.set(c.id, c);
      }
    }
    return Array.from(merged.values());
  }

  async updateContractSlaTargets(
    pscId: string,
    contractId: string,
    sla: {
      minAttendanceRatePercent: number;
      incidentResponseTimeMinutes: number;
      patrolCoveragePercent: number;
    },
  ): Promise<Contract> {
    const contract = await this.findById(pscId, contractId);
    contract.serviceLevelAgreements = {
      ...contract.serviceLevelAgreements,
      ...sla,
    };
    contract.updatedAt = new Date();
    this.contracts.set(contractId, contract);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscContract
        .update({
          where: { id: contractId },
          data: {
            serviceLevelAgreements: contract.serviceLevelAgreements as any,
          },
        })
        .catch(() => {});
    }

    return contract;
  }
}

