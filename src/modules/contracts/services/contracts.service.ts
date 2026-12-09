import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import * as crypto from 'crypto';
import { CurrentUserPayload } from '../../../common/decorators/current-user.decorator';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { Contract } from '../interfaces/contract.interface';
import {
  CreateContractDto,
  RenewContractDto,
  RequestContractTerminationDto,
  ReviewTerminationRequestDto,
  TerminateContractDto,
} from '../dto/create-contract.dto';
import { BillingUnit, ContractStatus, GrantStatus, IncidentStatus } from '../../../common/enums/status.enum';
import { GRANTS_PORT, IGrantsPort } from '../../grants/interfaces/grants-port.interface';
import { ServiceCatalogService } from '../../service-catalog/services/service-catalog.service';
import { IncidentsService } from '../../incidents/services/incidents.service';
import { AuditsService } from '../../audits/services/audits.service';
import { NotificationEvents } from '../../notifications/events/notification-events';

const LEGACY_SEED_CONTRACT_ID = 'contract-oderasafe-001';
const LEGACY_SEED_PSC_ID = 'psc-secureforce-001';
const LEGACY_SEED_ESTATE_ID = 'estate-oderasafe';

@Injectable()
export class ContractsService {
  private readonly logger = new Logger(ContractsService.name);
  private contracts: Map<string, Contract> = new Map();
  private terminationRequests: Map<string, any> = new Map();

  constructor(
    @Inject(GRANTS_PORT) private readonly grantsPort: IGrantsPort,
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly serviceCatalogService?: ServiceCatalogService,
    @Optional() private readonly incidentsService?: IncidentsService,
    @Optional() private readonly auditsService?: AuditsService,
    @Optional() private readonly eventEmitter?: EventEmitter2,
  ) {
    // Seed sample contract for OderaSafe Estate
    const defaultPscId = LEGACY_SEED_PSC_ID;
    const seedContract: Contract = {
      id: LEGACY_SEED_CONTRACT_ID,
      pscId: defaultPscId,
      estateId: LEGACY_SEED_ESTATE_ID,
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

  private async isDbReady(): Promise<boolean> {
    if (!this.prisma) {
      return false;
    }
    if (this.prisma.isDbConnected) {
      return true;
    }
    if (typeof this.prisma.ensureConnected === 'function') {
      return this.prisma.ensureConnected();
    }
    return false;
  }

  private mapFromDb(c: any): Contract {
    return {
      id: c.id,
      pscId: c.pscId,
      estateId: c.estateId,
      contractReference: c.contractReference,
      startDate: c.startDate,
      endDate: c.endDate,
      requiredGuardHeadcount: c.requiredGuardHeadcount,
      shiftPatterns: (c.shiftPatterns as string[]) || [],
      securityPostRequirements: (c.securityPostRequirements as any[]) || [],
      serviceLevelAgreements: (c.serviceLevelAgreements as any) || {},
      serviceCategoryIds: (c.serviceCategoryIds as string[]) || [],
      agreedFee: Number(c.agreedFee),
      currency: c.currency,
      billingMethod: c.billingMethod,
      billingFrequency: c.billingFrequency,
      contractStatus: c.contractStatus as ContractStatus,
      renewalHistory: (c.renewalHistory as any[]) || [],
      terminationReason: c.terminationReason || undefined,
      terminatedAt: c.terminatedAt || undefined,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    };
  }

  async createContract(pscId: string, dto: CreateContractDto): Promise<Contract> {
    const estateId = dto.estateId.trim();
    const contractReference = dto.contractReference.trim();
    const dbReady = await this.isDbReady();

    if (dbReady) {
      try {
        const existing = await this.prisma!.pscContract.findFirst({
          where: { pscId, contractReference },
        });
        if (existing) {
          throw new ConflictException(
            `Contract with reference ${contractReference} already exists`,
          );
        }
      } catch (err) {
        if (err instanceof ConflictException) throw err;
        this.logger.error(
          `Failed to check duplicate contract reference for pscId=${pscId}: ${(err as Error).message}`,
        );
        throw err;
      }
    } else {
      // In-memory duplicate check when DB is not connected (offline/unit test mode)
      for (const c of this.contracts.values()) {
        if (c.pscId === pscId && c.contractReference === contractReference) {
          throw new ConflictException(
            `Contract with reference ${contractReference} already exists`,
          );
        }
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

    const id = `contract-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;
    const currency = dto.currency || 'NGN';

    if (dbReady) {
      try {
        const created = await this.prisma!.pscContract.create({
          data: {
            id,
            pscId,
            estateId,
            contractReference,
            startDate: start,
            endDate: end,
            requiredGuardHeadcount: dto.requiredGuardHeadcount,
            shiftPatterns: dto.shiftPatterns as any,
            securityPostRequirements: dto.securityPostRequirements as any,
            serviceLevelAgreements: dto.serviceLevelAgreements as any,
            serviceCategoryIds: dto.serviceCategoryIds as any,
            agreedFee: resolvedFee,
            currency,
            billingMethod: dto.billingMethod,
            billingFrequency: dto.billingFrequency,
            contractStatus: 'PENDING_AUTHORIZATION',
          },
        });
        const mapped = this.mapFromDb(created);
        this.contracts.set(mapped.id, mapped);
        return mapped;
      } catch (err: any) {
        if (err?.code === 'P2002') {
          throw new ConflictException(
            `Contract with reference ${contractReference} already exists`,
          );
        }
        if (err?.code === 'P2003') {
          this.logger.error(
            `Foreign key violation creating contract (pscId=${pscId}, estateId=${estateId}): ${err.message}`,
          );
          throw new BadRequestException(
            `Unable to create contract: referenced PSC (${pscId}) does not exist`,
          );
        }
        this.logger.error(
          `Failed to persist contract to PostgreSQL (pscId=${pscId}, estateId=${estateId}): ${err?.message || err}`,
        );
        throw err;
      }
    }

    const newContract: Contract = {
      id,
      pscId,
      estateId,
      contractReference,
      startDate: start,
      endDate: end,
      requiredGuardHeadcount: dto.requiredGuardHeadcount,
      shiftPatterns: dto.shiftPatterns,
      securityPostRequirements: dto.securityPostRequirements,
      serviceLevelAgreements: dto.serviceLevelAgreements,
      serviceCategoryIds: dto.serviceCategoryIds,
      agreedFee: resolvedFee,
      currency,
      billingMethod: dto.billingMethod,
      billingFrequency: dto.billingFrequency,
      // Initial status: PENDING_AUTHORIZATION until Estate Admin grants access
      contractStatus: ContractStatus.PENDING_AUTHORIZATION,
      renewalHistory: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.contracts.set(id, newContract);
    return newContract;
  }

  async listContracts(pscId: string, estateId?: string): Promise<Contract[]> {
    if (await this.isDbReady()) {
      try {
        const where: any = { pscId };
        if (estateId) where.estateId = estateId;
        const dbList = await this.prisma!.pscContract.findMany({
          where,
          orderBy: { createdAt: 'desc' },
        });
        return dbList.map((c) => this.mapFromDb(c));
      } catch (err) {
        this.logger.error(
          `Failed to list contracts from PostgreSQL for pscId=${pscId}: ${(err as Error).message}`,
        );
        throw err;
      }
    }

    let list = Array.from(this.contracts.values()).filter((c) => c.pscId === pscId);
    if (estateId) {
      list = list.filter((c) => c.estateId === estateId);
    }
    return list;
  }

  async findById(pscId: string, contractId: string): Promise<Contract> {
    if (await this.isDbReady()) {
      try {
        const c = await this.prisma!.pscContract.findFirst({
          where: { id: contractId, pscId },
        });
        if (c) {
          return this.mapFromDb(c);
        }
      } catch (err) {
        this.logger.error(
          `Failed to fetch contract ${contractId} from PostgreSQL for pscId=${pscId}: ${(err as Error).message}`,
        );
        throw err;
      }

      if (contractId === LEGACY_SEED_CONTRACT_ID && pscId === LEGACY_SEED_PSC_ID) {
        const seedContract = this.contracts.get(contractId);
        if (seedContract) {
          return seedContract;
        }
      }

      throw new NotFoundException(`Contract with ID ${contractId} not found in this PSC`);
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

    const updatedHistory = [
      ...contract.renewalHistory,
      {
        previousEndDate: contract.endDate,
        renewedAt: new Date(),
        renewedBy,
      },
    ];
    const updatedFee =
      dto.revisedAgreedFee !== undefined ? dto.revisedAgreedFee : contract.agreedFee;

    if (await this.isDbReady()) {
      try {
        const updatedRow = await this.prisma!.pscContract.update({
          where: { id: contractId },
          data: {
            endDate: newEnd,
            agreedFee: updatedFee,
            contractStatus: 'ACTIVE',
            renewalHistory: updatedHistory as any,
          },
        });
        const mapped = this.mapFromDb(updatedRow);
        this.contracts.set(contractId, mapped);
        return mapped;
      } catch (err: any) {
        if (err?.code === 'P2025' && contractId === LEGACY_SEED_CONTRACT_ID) {
          // Legacy in-memory staging seed may not exist in PostgreSQL
        } else {
          this.logger.error(
            `Failed to renew contract ${contractId} in PostgreSQL: ${err?.message || err}`,
          );
          throw err;
        }
      }
    }

    contract.renewalHistory = updatedHistory;
    contract.endDate = newEnd;
    contract.agreedFee = updatedFee;
    contract.contractStatus = ContractStatus.ACTIVE;
    contract.updatedAt = new Date();
    this.contracts.set(contractId, contract);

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

    const terminatedAt = dto.effectiveDate ? new Date(dto.effectiveDate) : new Date();
    let persistedContract: Contract | undefined;

    if (await this.isDbReady()) {
      try {
        const updatedRow = await this.prisma!.pscContract.update({
          where: { id: contractId },
          data: {
            contractStatus: 'TERMINATED',
            terminationReason: dto.terminationReason,
            terminatedAt,
          },
        });
        persistedContract = this.mapFromDb(updatedRow);
      } catch (err: any) {
        if (err?.code === 'P2025' && contractId === LEGACY_SEED_CONTRACT_ID) {
          // Legacy in-memory staging seed may not exist in PostgreSQL
        } else {
          this.logger.error(
            `Failed to terminate contract ${contractId} in PostgreSQL: ${err?.message || err}`,
          );
          throw err;
        }
      }
    }

    const updatedContract = persistedContract ?? contract;
    updatedContract.contractStatus = ContractStatus.TERMINATED;
    updatedContract.terminationReason = dto.terminationReason;
    updatedContract.terminatedAt = terminatedAt;
    updatedContract.updatedAt = new Date();
    this.contracts.set(contractId, updatedContract);

    // Enforce Rule: Immediately revoke all active estate grants for this contract / estate
    const grants = (await this.grantsPort.listGrantsForPsc(pscId)) || [];
    const relatedGrants = grants.filter(
      (g) =>
        (g.contractId === contractId || g.estateId === updatedContract.estateId) &&
        g.status === GrantStatus.ACTIVE,
    );
    for (const g of relatedGrants) {
      await this.grantsPort.revokeGrant(
        g.id,
        'system-contract-termination',
        `Contract ${updatedContract.contractReference} terminated: ${dto.terminationReason}`,
      );
    }

    updatedContract.handoverSummary = {
      openIncidentsHandedOver,
      openCorrectiveActionsHandedOver,
      grantRevoked: relatedGrants.length > 0,
      handedOverAt: new Date(),
    };
    this.contracts.set(contractId, updatedContract);

    return updatedContract;
  }

  async listContractsByEstate(estateId: string): Promise<Contract[]> {
    if (await this.isDbReady()) {
      try {
        const rows = await this.prisma!.pscContract.findMany({
          where: { estateId },
          orderBy: { createdAt: 'desc' },
        });
        const mapped = rows.map((r) => this.mapFromDb(r));
        if (
          estateId === LEGACY_SEED_ESTATE_ID &&
          !mapped.some((c) => c.id === LEGACY_SEED_CONTRACT_ID)
        ) {
          const seedContract = this.contracts.get(LEGACY_SEED_CONTRACT_ID);
          if (seedContract) {
            mapped.push(seedContract);
          }
        }
        return mapped;
      } catch (err) {
        this.logger.error(
          `Failed to list contracts by estateId=${estateId} from PostgreSQL: ${(err as Error).message}`,
        );
        throw err;
      }
    }

    return Array.from(this.contracts.values()).filter((c) => c.estateId === estateId);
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
    const updatedSla = {
      ...contract.serviceLevelAgreements,
      ...sla,
    };

    if (await this.isDbReady()) {
      try {
        const updatedRow = await this.prisma!.pscContract.update({
          where: { id: contractId },
          data: {
            serviceLevelAgreements: updatedSla as any,
          },
        });
        const mapped = this.mapFromDb(updatedRow);
        this.contracts.set(contractId, mapped);
        return mapped;
      } catch (err: any) {
        if (err?.code === 'P2025' && contractId === LEGACY_SEED_CONTRACT_ID) {
          // Legacy in-memory staging seed may not exist in PostgreSQL
        } else {
          this.logger.error(
            `Failed to update SLA targets for contract ${contractId} in PostgreSQL: ${err?.message || err}`,
          );
          throw err;
        }
      }
    }

    contract.serviceLevelAgreements = updatedSla;
    contract.updatedAt = new Date();
    this.contracts.set(contractId, contract);

    return contract;
  }

  async requestTermination(
    pscId: string,
    estateId: string,
    contractId: string,
    actor: CurrentUserPayload,
    dto: RequestContractTerminationDto,
  ) {
    const contract = await this.findById(pscId, contractId);
    if (contract.estateId !== estateId) {
      throw new ForbiddenException(
        'Access denied: Contract does not belong to your estate scope',
      );
    }
    if (contract.contractStatus === ContractStatus.TERMINATED) {
      throw new BadRequestException('Contract is already terminated');
    }

    const requestId = `treq-${crypto.randomUUID()}`;
    const preferredEndDate = dto.preferredEndDate
      ? new Date(dto.preferredEndDate)
      : null;

    let saved: any;
    if (await this.isDbReady()) {
      saved = await this.prisma!.pscContractTerminationRequest.create({
        data: {
          id: requestId,
          pscId,
          contractId,
          estateId,
          requestedByUserId: actor.id,
          requestedByEmail: actor.email,
          reason: dto.reason,
          preferredEndDate,
          status: 'PENDING',
        },
      });
    } else {
      saved = {
        id: requestId,
        pscId,
        contractId,
        estateId,
        requestedByUserId: actor.id,
        requestedByEmail: actor.email,
        reason: dto.reason,
        preferredEndDate,
        status: 'PENDING',
        reviewedByUserId: null,
        reviewedAt: null,
        reviewNotes: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      this.terminationRequests.set(requestId, saved);
    }

    this.eventEmitter?.emit(NotificationEvents.CONTRACT_TERMINATION_REQUESTED, {
      pscId,
      requestId: saved.id,
      contractId,
      contractReference: contract.contractReference,
      estateId,
      requestedByUserId: actor.id,
      requestedByEmail: actor.email,
      reason: dto.reason,
      preferredEndDate: preferredEndDate ?? undefined,
    });

    return saved;
  }

  async listTerminationRequests(
    pscId: string,
    contractId: string,
    scopedEstateId?: string,
  ) {
    const contract = await this.findById(pscId, contractId);
    if (scopedEstateId && contract.estateId !== scopedEstateId) {
      throw new ForbiddenException(
        'Access denied: Contract does not belong to your estate scope',
      );
    }

    if (await this.isDbReady()) {
      return this.prisma!.pscContractTerminationRequest.findMany({
        where: { pscId, contractId },
        orderBy: { createdAt: 'desc' },
      });
    }

    return Array.from(this.terminationRequests.values())
      .filter((r) => r.pscId === pscId && r.contractId === contractId)
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
  }

  async reviewTerminationRequest(
    pscId: string,
    contractId: string,
    requestId: string,
    actor: CurrentUserPayload | undefined,
    dto: ReviewTerminationRequestDto,
  ) {
    const contract = await this.findById(pscId, contractId);
    const dbReady = await this.isDbReady();

    let existing: any;
    if (dbReady) {
      existing = await this.prisma!.pscContractTerminationRequest.findFirst({
        where: { id: requestId, pscId, contractId },
      });
    } else {
      const candidate = this.terminationRequests.get(requestId);
      if (
        candidate &&
        candidate.pscId === pscId &&
        candidate.contractId === contractId
      ) {
        existing = candidate;
      }
    }

    if (!existing) {
      throw new NotFoundException(
        `Termination request ${requestId} not found for contract ${contractId}`,
      );
    }

    if (existing.status !== 'PENDING') {
      throw new BadRequestException(
        `Termination request ${requestId} has already been reviewed (${existing.status})`,
      );
    }

    const reviewedAt = new Date();
    const reviewedByUserId = actor?.id || 'system-psc-admin';
    const reviewNotes = dto.reviewNotes ?? null;

    let updatedRequest: any;
    if (dbReady) {
      updatedRequest = await this.prisma!.pscContractTerminationRequest.update({
        where: { id: requestId },
        data: {
          status: dto.status,
          reviewedByUserId,
          reviewedAt,
          reviewNotes,
        },
      });
    } else {
      updatedRequest = {
        ...existing,
        status: dto.status,
        reviewedByUserId,
        reviewedAt,
        reviewNotes,
        updatedAt: reviewedAt,
      };
      this.terminationRequests.set(requestId, updatedRequest);
    }

    let updatedContract = contract;
    if (
      dto.status === 'APPROVED' &&
      contract.contractStatus !== ContractStatus.TERMINATED
    ) {
      const effectiveDate =
        dto.effectiveDate ||
        (existing.preferredEndDate
          ? new Date(existing.preferredEndDate).toISOString()
          : undefined);
      updatedContract = await this.terminateContract(pscId, contractId, {
        terminationReason: dto.reviewNotes || existing.reason,
        effectiveDate,
      });
    }

    return {
      request: updatedRequest,
      contract: updatedContract,
    };
  }
}

