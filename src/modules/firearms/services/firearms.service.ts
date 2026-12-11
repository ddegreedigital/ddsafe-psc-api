import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { WorkforceService } from '../../workforce/services/workforce.service';
import {
  AmmunitionMovementType,
  CreateFirearmDto,
  CreateFirearmInspectionDto,
  FirearmCondition,
  FirearmStatus,
  IssueFirearmDto,
  RecordAmmunitionMovementDto,
  ReturnFirearmDto,
  UpdateFirearmDto,
  WeaponType,
} from '../dto/firearm.dto';

export interface FirearmRecord {
  id: string;
  pscId: string;
  serialNumber: string;
  make: string;
  model: string;
  weaponType: WeaponType;
  calibre: string;
  permitNumber: string;
  issuingAuthority: string;
  permitExpiryDate: Date;
  certificateUrl?: string;
  armoryLocation: string;
  status: FirearmStatus;
  currentCustodianGuardId?: string;
  currentEstateId?: string;
  lastInspectionDate?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface FirearmCustodyLogRecord {
  id: string;
  pscId: string;
  firearmId: string;
  guardId: string;
  estateId: string;
  siteId?: string;
  action: 'SIGN_OUT' | 'SIGN_IN';
  roundsIssued: number;
  roundsReturned?: number;
  roundsExpended?: number;
  conditionOnAction: string;
  authorizedByUserId: string;
  notes?: string;
  occurredAt: Date;
}

export interface AmmunitionStockRecord {
  id: string;
  pscId: string;
  calibre: string;
  armoryLocation: string;
  quantityAvailable: number;
  reorderThreshold: number;
  lotNumber?: string;
  isLowStock: boolean;
  updatedAt: Date;
}

export interface FirearmInspectionRecord {
  id: string;
  pscId: string;
  firearmId: string;
  inspectorUserId: string;
  inspectionDate: Date;
  condition: FirearmCondition;
  serialVerified: boolean;
  safetyMechanismPassed: boolean;
  barrelClearPassed: boolean;
  findings: string;
  evidencePhotoUrls: string[];
  nextInspectionDue?: Date;
  createdAt: Date;
}

@Injectable()
export class FirearmsService {
  private readonly firearms: Map<string, FirearmRecord> = new Map();
  private readonly custodyLogs: Map<string, FirearmCustodyLogRecord> =
    new Map();
  private readonly ammoStocks: Map<string, AmmunitionStockRecord> = new Map();
  private readonly inspections: Map<string, FirearmInspectionRecord> =
    new Map();

  constructor(
    private readonly workforceService: WorkforceService,
    @Optional() private readonly prisma?: PrismaService,
  ) {
    const seedFirearm: FirearmRecord = {
      id: 'fa-001',
      pscId: 'psc-secureforce-001',
      serialNumber: 'SN-PUMP-2026-0001',
      make: 'Mossberg',
      model: '500 Persuader',
      weaponType: WeaponType.PUMP_ACTION,
      calibre: '12-Gauge',
      permitNumber: 'NPF/ARM/2026/1001',
      issuingAuthority: 'NPF / NSCDC',
      permitExpiryDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
      armoryLocation: 'Ikeja HQ Main Armory',
      status: FirearmStatus.IN_ARMORY,
      createdAt: new Date('2026-09-01T08:00:00Z'),
      updatedAt: new Date('2026-09-01T08:00:00Z'),
    };
    this.firearms.set(seedFirearm.id, seedFirearm);

    const seedAmmo: AmmunitionStockRecord = {
      id: 'ammo-001',
      pscId: 'psc-secureforce-001',
      calibre: '12-Gauge',
      armoryLocation: 'Ikeja HQ Main Armory',
      quantityAvailable: 200,
      reorderThreshold: 50,
      lotNumber: 'LOT-2026-12G-01',
      isLowStock: false,
      updatedAt: new Date('2026-09-01T08:00:00Z'),
    };
    this.ammoStocks.set(seedAmmo.id, seedAmmo);
  }

  private mapFirearmFromDb(row: any): FirearmRecord {
    return {
      id: row.id,
      pscId: row.pscId,
      serialNumber: row.serialNumber,
      make: row.make,
      model: row.model,
      weaponType: row.weaponType as WeaponType,
      calibre: row.calibre,
      permitNumber: row.permitNumber,
      issuingAuthority: row.issuingAuthority,
      permitExpiryDate: row.permitExpiryDate,
      certificateUrl: row.certificateUrl || undefined,
      armoryLocation: row.armoryLocation,
      status: row.status as FirearmStatus,
      currentCustodianGuardId: row.currentCustodianGuardId || undefined,
      currentEstateId: row.currentEstateId || undefined,
      lastInspectionDate: row.lastInspectionDate || undefined,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private mapStockFromDb(row: any): AmmunitionStockRecord {
    return {
      id: row.id,
      pscId: row.pscId,
      calibre: row.calibre,
      armoryLocation: row.armoryLocation,
      quantityAvailable: row.quantityAvailable,
      reorderThreshold: row.reorderThreshold,
      lotNumber: row.lotNumber || undefined,
      isLowStock: row.quantityAvailable <= row.reorderThreshold,
      updatedAt: row.updatedAt,
    };
  }

  private mapInspectionFromDb(row: any): FirearmInspectionRecord {
    return {
      id: row.id,
      pscId: row.pscId,
      firearmId: row.firearmId,
      inspectorUserId: row.inspectorUserId,
      inspectionDate: row.inspectionDate,
      condition: row.condition as FirearmCondition,
      serialVerified: Boolean(row.serialVerified),
      safetyMechanismPassed: Boolean(row.safetyMechanismPassed),
      barrelClearPassed: Boolean(row.barrelClearPassed),
      findings: row.findings,
      evidencePhotoUrls: Array.isArray(row.evidencePhotoUrls)
        ? (row.evidencePhotoUrls as string[])
        : [],
      nextInspectionDue: row.nextInspectionDue || undefined,
      createdAt: row.createdAt,
    };
  }

  async listFirearms(
    pscId: string,
    filters?: { status?: string; weaponType?: string; armoryLocation?: string },
  ): Promise<FirearmRecord[]> {
    const merged = new Map<string, FirearmRecord>();
    if (this.prisma?.isDbConnected) {
      try {
        const where: Record<string, any> = { pscId };
        if (filters?.status) where.status = filters.status;
        if (filters?.weaponType) where.weaponType = filters.weaponType;
        if (filters?.armoryLocation) {
          where.armoryLocation = filters.armoryLocation;
        }
        const rows = await this.prisma.pscFirearm.findMany({
          where,
          orderBy: { createdAt: 'desc' },
        });
        for (const r of rows) {
          const m = this.mapFirearmFromDb(r);
          merged.set(m.id, m);
          this.firearms.set(m.id, m);
        }
      } catch {
        // Fallback
      }
    }

    for (const f of this.firearms.values()) {
      if (f.pscId !== pscId || merged.has(f.id)) continue;
      if (filters?.status && f.status !== filters.status) continue;
      if (filters?.weaponType && f.weaponType !== filters.weaponType) continue;
      if (
        filters?.armoryLocation &&
        f.armoryLocation !== filters.armoryLocation
      ) {
        continue;
      }
      merged.set(f.id, f);
    }

    return Array.from(merged.values());
  }

  async registerFirearm(
    pscId: string,
    dto: CreateFirearmDto,
  ): Promise<FirearmRecord> {
    if (this.prisma?.isDbConnected) {
      const existingDb = await this.prisma.pscFirearm
        .findFirst({
          where: {
            pscId,
            serialNumber: { equals: dto.serialNumber, mode: 'insensitive' },
          },
          select: { id: true },
        })
        .catch(() => null);
      if (existingDb) {
        throw new ConflictException(
          `Firearm with serial number ${dto.serialNumber} already exists in this PSC`,
        );
      }
    } else {
      const existing = await this.listFirearms(pscId);
      if (
        existing.some(
          (f) => f.serialNumber.toLowerCase() === dto.serialNumber.toLowerCase(),
        )
      ) {
        throw new ConflictException(
          `Firearm with serial number ${dto.serialNumber} already exists in this PSC`,
        );
      }
    }

    const id = `fa-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date();
    const record: FirearmRecord = {
      id,
      pscId,
      serialNumber: dto.serialNumber,
      make: dto.make,
      model: dto.model,
      weaponType: dto.weaponType,
      calibre: dto.calibre,
      permitNumber: dto.permitNumber,
      issuingAuthority: dto.issuingAuthority || 'NPF / NSCDC',
      permitExpiryDate: new Date(dto.permitExpiryDate),
      certificateUrl: dto.certificateUrl,
      armoryLocation: dto.armoryLocation,
      status: FirearmStatus.IN_ARMORY,
      createdAt: now,
      updatedAt: now,
    };

    this.firearms.set(id, record);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscFirearm
        .create({
          data: {
            id,
            pscId,
            serialNumber: record.serialNumber,
            make: record.make,
            model: record.model,
            weaponType: record.weaponType,
            calibre: record.calibre,
            permitNumber: record.permitNumber,
            issuingAuthority: record.issuingAuthority,
            permitExpiryDate: record.permitExpiryDate,
            certificateUrl: record.certificateUrl ?? null,
            armoryLocation: record.armoryLocation,
            status: record.status,
          },
        })
        .catch(() => {});
    }

    return record;
  }

  async findFirearmById(
    pscId: string,
    firearmId: string,
  ): Promise<FirearmRecord> {
    const cached = this.firearms.get(firearmId);
    if (cached && cached.pscId === pscId) return cached;

    if (this.prisma?.isDbConnected) {
      const row = await this.prisma.pscFirearm
        .findFirst({ where: { id: firearmId, pscId } })
        .catch(() => null);
      if (row) {
        const mapped = this.mapFirearmFromDb(row);
        this.firearms.set(mapped.id, mapped);
        return mapped;
      }
    }

    throw new NotFoundException(`Firearm ${firearmId} not found`);
  }

  async getFirearmDetail(pscId: string, firearmId: string) {
    const firearm = await this.findFirearmById(pscId, firearmId);
    const custodyLogs = await this.getCustodyLogsForFirearm(pscId, firearmId);
    const inspections = await this.listInspections(pscId, firearmId);
    return {
      ...firearm,
      custodyLogs,
      inspections,
    };
  }

  private async getCustodyLogsForFirearm(
    pscId: string,
    firearmId: string,
  ): Promise<FirearmCustodyLogRecord[]> {
    const merged = new Map<string, FirearmCustodyLogRecord>();
    if (this.prisma?.isDbConnected) {
      const rows = await this.prisma.pscFirearmCustodyLog
        .findMany({
          where: { pscId, firearmId },
          orderBy: { occurredAt: 'desc' },
        })
        .catch(() => []);
      for (const r of rows) {
        const mapped: FirearmCustodyLogRecord = {
          id: r.id,
          pscId: r.pscId,
          firearmId: r.firearmId,
          guardId: r.guardId,
          estateId: r.estateId,
          siteId: r.siteId || undefined,
          action: r.action as 'SIGN_OUT' | 'SIGN_IN',
          roundsIssued: r.roundsIssued,
          roundsReturned: r.roundsReturned ?? undefined,
          roundsExpended: r.roundsExpended ?? undefined,
          conditionOnAction: r.conditionOnAction,
          authorizedByUserId: r.authorizedByUserId,
          notes: r.notes || undefined,
          occurredAt: r.occurredAt,
        };
        merged.set(mapped.id, mapped);
      }
    }
    for (const log of this.custodyLogs.values()) {
      if (
        log.pscId === pscId &&
        log.firearmId === firearmId &&
        !merged.has(log.id)
      ) {
        merged.set(log.id, log);
      }
    }
    return Array.from(merged.values()).sort(
      (a, b) => b.occurredAt.getTime() - a.occurredAt.getTime(),
    );
  }

  async updateFirearm(
    pscId: string,
    firearmId: string,
    dto: UpdateFirearmDto,
  ): Promise<FirearmRecord> {
    const existing = await this.findFirearmById(pscId, firearmId);
    const updated: FirearmRecord = {
      ...existing,
      ...(dto.status !== undefined ? { status: dto.status } : {}),
      ...(dto.permitNumber !== undefined
        ? { permitNumber: dto.permitNumber }
        : {}),
      ...(dto.permitExpiryDate !== undefined
        ? { permitExpiryDate: new Date(dto.permitExpiryDate) }
        : {}),
      ...(dto.certificateUrl !== undefined
        ? { certificateUrl: dto.certificateUrl }
        : {}),
      ...(dto.armoryLocation !== undefined
        ? { armoryLocation: dto.armoryLocation }
        : {}),
      updatedAt: new Date(),
    };

    this.firearms.set(firearmId, updated);
    if (this.prisma?.isDbConnected) {
      await this.prisma.pscFirearm
        .update({
          where: { id: firearmId },
          data: {
            status: updated.status,
            permitNumber: updated.permitNumber,
            permitExpiryDate: updated.permitExpiryDate,
            certificateUrl: updated.certificateUrl ?? null,
            armoryLocation: updated.armoryLocation,
          },
        })
        .catch(() => {});
    }

    return updated;
  }

  async issueFirearm(
    pscId: string,
    firearmId: string,
    dto: IssueFirearmDto,
    authorizedByUserId: string,
  ) {
    const firearm = await this.findFirearmById(pscId, firearmId);

    if (firearm.status !== FirearmStatus.IN_ARMORY) {
      throw new BadRequestException(
        `Firearm ${firearm.serialNumber} cannot be issued while status is ${firearm.status}`,
      );
    }
    if (new Date(firearm.permitExpiryDate) <= new Date()) {
      throw new BadRequestException(
        `Firearm ${firearm.serialNumber} permit (${firearm.permitNumber}) has expired`,
      );
    }

    const guard = await this.workforceService.findById(pscId, dto.guardId);
    if (!guard.isEligibleForDeployment) {
      throw new BadRequestException(
        `Guard ${guard.firstName} ${guard.lastName} is not eligible for deployment: ${guard.ineligibilityReasons.join('; ')}`,
      );
    }

    const roundsIssued = dto.roundsIssued ?? 0;
    if (roundsIssued > 0) {
      await this.adjustAmmunitionStock(
        pscId,
        {
          calibre: firearm.calibre,
          armoryLocation: firearm.armoryLocation,
          movementType: AmmunitionMovementType.ISSUE,
          quantity: roundsIssued,
          notes: `Issued with firearm ${firearm.serialNumber} to guard ${guard.id}`,
        },
        authorizedByUserId,
        firearm.id,
      );
    }

    const now = new Date();
    const logId = `fcust-${crypto.randomUUID().slice(0, 10)}`;
    const custodyLog: FirearmCustodyLogRecord = {
      id: logId,
      pscId,
      firearmId,
      guardId: dto.guardId,
      estateId: dto.estateId,
      siteId: dto.siteId,
      action: 'SIGN_OUT',
      roundsIssued,
      conditionOnAction: dto.conditionOnAction,
      authorizedByUserId,
      notes: dto.notes,
      occurredAt: now,
    };
    this.custodyLogs.set(logId, custodyLog);

    const updatedFirearm: FirearmRecord = {
      ...firearm,
      status: FirearmStatus.ISSUED,
      currentCustodianGuardId: dto.guardId,
      currentEstateId: dto.estateId,
      updatedAt: now,
    };
    this.firearms.set(firearmId, updatedFirearm);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscFirearmCustodyLog
        .create({
          data: {
            id: logId,
            pscId,
            firearmId,
            guardId: dto.guardId,
            estateId: dto.estateId,
            siteId: dto.siteId ?? null,
            action: 'SIGN_OUT',
            roundsIssued,
            conditionOnAction: dto.conditionOnAction,
            authorizedByUserId,
            notes: dto.notes ?? null,
            occurredAt: now,
          },
        })
        .catch(() => {});

      await this.prisma.pscFirearm
        .update({
          where: { id: firearmId },
          data: {
            status: FirearmStatus.ISSUED,
            currentCustodianGuardId: dto.guardId,
            currentEstateId: dto.estateId,
          },
        })
        .catch(() => {});
    }

    return {
      firearm: updatedFirearm,
      custodyLog,
    };
  }

  async returnFirearm(
    pscId: string,
    firearmId: string,
    dto: ReturnFirearmDto,
    authorizedByUserId: string,
  ) {
    const firearm = await this.findFirearmById(pscId, firearmId);
    if (firearm.status !== FirearmStatus.ISSUED) {
      throw new BadRequestException(
        `Firearm ${firearm.serialNumber} is not currently ISSUED (status: ${firearm.status})`,
      );
    }

    const roundsReturned = dto.roundsReturned ?? 0;
    const roundsExpended = dto.roundsExpended ?? 0;
    if (roundsReturned > 0) {
      await this.adjustAmmunitionStock(
        pscId,
        {
          calibre: firearm.calibre,
          armoryLocation: firearm.armoryLocation,
          movementType: AmmunitionMovementType.RETURN,
          quantity: roundsReturned,
          notes: `Returned with firearm ${firearm.serialNumber}`,
        },
        authorizedByUserId,
        firearm.id,
      );
    }

    const now = new Date();
    const logId = `fcust-${crypto.randomUUID().slice(0, 10)}`;
    const custodyLog: FirearmCustodyLogRecord = {
      id: logId,
      pscId,
      firearmId,
      guardId: firearm.currentCustodianGuardId || 'unknown',
      estateId: firearm.currentEstateId || 'unknown',
      action: 'SIGN_IN',
      roundsIssued: 0,
      roundsReturned,
      roundsExpended,
      conditionOnAction: dto.conditionOnAction,
      authorizedByUserId,
      notes: dto.notes,
      occurredAt: now,
    };
    this.custodyLogs.set(logId, custodyLog);

    const updatedFirearm: FirearmRecord = {
      ...firearm,
      status: FirearmStatus.IN_ARMORY,
      currentCustodianGuardId: undefined,
      currentEstateId: undefined,
      updatedAt: now,
    };
    this.firearms.set(firearmId, updatedFirearm);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscFirearmCustodyLog
        .create({
          data: {
            id: logId,
            pscId,
            firearmId,
            guardId: custodyLog.guardId,
            estateId: custodyLog.estateId,
            action: 'SIGN_IN',
            roundsIssued: 0,
            roundsReturned,
            roundsExpended,
            conditionOnAction: dto.conditionOnAction,
            authorizedByUserId,
            notes: dto.notes ?? null,
            occurredAt: now,
          },
        })
        .catch(() => {});

      await this.prisma.pscFirearm
        .update({
          where: { id: firearmId },
          data: {
            status: FirearmStatus.IN_ARMORY,
            currentCustodianGuardId: null,
            currentEstateId: null,
          },
        })
        .catch(() => {});
    }

    return {
      firearm: updatedFirearm,
      custodyLog,
    };
  }

  async listAmmunitionStocks(pscId: string): Promise<AmmunitionStockRecord[]> {
    const merged = new Map<string, AmmunitionStockRecord>();
    if (this.prisma?.isDbConnected) {
      const rows = await this.prisma.pscAmmunitionStock
        .findMany({ where: { pscId } })
        .catch(() => []);
      for (const r of rows) {
        const m = this.mapStockFromDb(r);
        merged.set(m.id, m);
        this.ammoStocks.set(m.id, m);
      }
    }
    for (const s of this.ammoStocks.values()) {
      if (s.pscId === pscId && !merged.has(s.id)) {
        merged.set(s.id, s);
      }
    }
    return Array.from(merged.values());
  }

  async adjustAmmunitionStock(
    pscId: string,
    dto: RecordAmmunitionMovementDto,
    performedByUserId: string,
    referenceFirearmId?: string,
  ) {
    const stocks = await this.listAmmunitionStocks(pscId);
    let stock = stocks.find(
      (s) =>
        s.calibre.toLowerCase() === dto.calibre.toLowerCase() &&
        s.armoryLocation.toLowerCase() === dto.armoryLocation.toLowerCase(),
    );

    const isAddition =
      dto.movementType === AmmunitionMovementType.RESTOCK ||
      dto.movementType === AmmunitionMovementType.RETURN;
    const isSubtraction =
      dto.movementType === AmmunitionMovementType.ISSUE ||
      dto.movementType === AmmunitionMovementType.EXPENDED;

    const delta = isAddition
      ? Math.abs(dto.quantity)
      : isSubtraction
        ? -Math.abs(dto.quantity)
        : dto.quantity;

    const currentQty = stock?.quantityAvailable ?? 0;
    const nextQty = currentQty + delta;
    if (nextQty < 0) {
      throw new BadRequestException(
        `Insufficient ${dto.calibre} ammunition at ${dto.armoryLocation}: available=${currentQty}, requested=${Math.abs(delta)}`,
      );
    }

    const now = new Date();
    const threshold = dto.reorderThreshold ?? stock?.reorderThreshold ?? 50;
    if (!stock) {
      stock = {
        id: `ammo-${crypto.randomUUID().slice(0, 10)}`,
        pscId,
        calibre: dto.calibre,
        armoryLocation: dto.armoryLocation,
        quantityAvailable: nextQty,
        reorderThreshold: threshold,
        lotNumber: dto.lotNumber,
        isLowStock: nextQty <= threshold,
        updatedAt: now,
      };
    } else {
      stock = {
        ...stock,
        quantityAvailable: nextQty,
        reorderThreshold: threshold,
        lotNumber: dto.lotNumber ?? stock.lotNumber,
        isLowStock: nextQty <= threshold,
        updatedAt: now,
      };
    }

    this.ammoStocks.set(stock.id, stock);
    const movementId = `ammov-${crypto.randomUUID().slice(0, 10)}`;

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscAmmunitionStock
        .upsert({
          where: {
            pscId_calibre_armoryLocation: {
              pscId,
              calibre: stock.calibre,
              armoryLocation: stock.armoryLocation,
            },
          },
          update: {
            quantityAvailable: stock.quantityAvailable,
            reorderThreshold: stock.reorderThreshold,
            lotNumber: stock.lotNumber ?? null,
          },
          create: {
            id: stock.id,
            pscId,
            calibre: stock.calibre,
            armoryLocation: stock.armoryLocation,
            quantityAvailable: stock.quantityAvailable,
            reorderThreshold: stock.reorderThreshold,
            lotNumber: stock.lotNumber ?? null,
          },
        })
        .catch(() => {});

      await this.prisma.pscAmmunitionMovement
        .create({
          data: {
            id: movementId,
            pscId,
            stockId: stock.id,
            movementType: dto.movementType,
            quantityDelta: delta,
            balanceAfter: nextQty,
            referenceFirearmId: referenceFirearmId ?? null,
            performedByUserId,
            notes: dto.notes ?? null,
          },
        })
        .catch(() => {});
    }

    return {
      stock,
      movement: {
        id: movementId,
        movementType: dto.movementType,
        quantityDelta: delta,
        balanceAfter: nextQty,
        createdAt: now,
      },
    };
  }

  async listInspections(
    pscId: string,
    firearmId?: string,
  ): Promise<FirearmInspectionRecord[]> {
    const merged = new Map<string, FirearmInspectionRecord>();
    if (this.prisma?.isDbConnected) {
      const rows = await this.prisma.pscFirearmInspection
        .findMany({
          where: { pscId, ...(firearmId ? { firearmId } : {}) },
          orderBy: { inspectionDate: 'desc' },
        })
        .catch(() => []);
      for (const r of rows) {
        const m = this.mapInspectionFromDb(r);
        merged.set(m.id, m);
        this.inspections.set(m.id, m);
      }
    }
    for (const insp of this.inspections.values()) {
      if (
        insp.pscId === pscId &&
        (!firearmId || insp.firearmId === firearmId) &&
        !merged.has(insp.id)
      ) {
        merged.set(insp.id, insp);
      }
    }
    return Array.from(merged.values()).sort(
      (a, b) => b.inspectionDate.getTime() - a.inspectionDate.getTime(),
    );
  }

  async recordInspection(
    pscId: string,
    firearmId: string,
    dto: CreateFirearmInspectionDto,
    inspectorUserId: string,
  ) {
    const firearm = await this.findFirearmById(pscId, firearmId);
    const inspectionDate = dto.inspectionDate
      ? new Date(dto.inspectionDate)
      : new Date();

    const id = `finsp-${crypto.randomUUID().slice(0, 10)}`;
    const record: FirearmInspectionRecord = {
      id,
      pscId,
      firearmId,
      inspectorUserId,
      inspectionDate,
      condition: dto.condition,
      serialVerified: dto.serialVerified,
      safetyMechanismPassed: dto.safetyMechanismPassed,
      barrelClearPassed: dto.barrelClearPassed,
      findings: dto.findings,
      evidencePhotoUrls: dto.evidencePhotoUrls || [],
      nextInspectionDue: dto.nextInspectionDue
        ? new Date(dto.nextInspectionDue)
        : undefined,
      createdAt: new Date(),
    };

    this.inspections.set(id, record);

    const nextStatus =
      dto.condition === FirearmCondition.DEFECTIVE
        ? FirearmStatus.UNDER_MAINTENANCE
        : firearm.status;

    const updatedFirearm: FirearmRecord = {
      ...firearm,
      status: nextStatus,
      lastInspectionDate: inspectionDate,
      updatedAt: new Date(),
    };
    this.firearms.set(firearmId, updatedFirearm);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscFirearmInspection
        .create({
          data: {
            id,
            pscId,
            firearmId,
            inspectorUserId,
            inspectionDate,
            condition: record.condition,
            serialVerified: record.serialVerified,
            safetyMechanismPassed: record.safetyMechanismPassed,
            barrelClearPassed: record.barrelClearPassed,
            findings: record.findings,
            evidencePhotoUrls: record.evidencePhotoUrls as any,
            nextInspectionDue: record.nextInspectionDue ?? null,
          },
        })
        .catch(() => {});

      await this.prisma.pscFirearm
        .update({
          where: { id: firearmId },
          data: {
            status: nextStatus,
            lastInspectionDate: inspectionDate,
          },
        })
        .catch(() => {});
    }

    return {
      inspection: record,
      firearm: updatedFirearm,
    };
  }
}
