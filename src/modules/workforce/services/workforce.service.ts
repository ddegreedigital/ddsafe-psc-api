import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../../../common/prisma/prisma.service';
import {
  GuardProfile,
  EquipmentRecord,
  TrainingRecord,
  ScorecardRecord,
} from '../interfaces/guard.interface';
import { CreateGuardDto } from '../dto/create-guard.dto';
import { GuardSelfOnboardDto } from '../dto/guard-self-onboard.dto';
import {
  ApproveGuardApplicationDto,
  QueryGuardApplicationsDto,
  RejectGuardApplicationDto,
} from '../dto/guard-application.dto';
import { IssueEquipmentDto, ReturnEquipmentDto } from '../dto/record-equipment.dto';
import { RecordTrainingDto } from '../dto/record-training.dto';
import { RecordScorecardDto } from '../dto/record-scorecard.dto';
import { QueryGuardDto } from '../dto/query-guard.dto';
import {
  EmploymentStatus,
  EquipmentStatus,
  VettingStatus,
} from '../../../common/enums/status.enum';

@Injectable()
export class WorkforceService {
  // In-memory store; will be backed by Hub/PSC DB schema
  private guards: Map<string, GuardProfile> = new Map();
  private inviteTokens: Map<string, string> = new Map();

  constructor(@Optional() private readonly prisma?: PrismaService) {
    // Seed initial guards for development and FE inspection
    const defaultPscId = 'psc-secureforce-001';
    const seedGuard1: GuardProfile = {
      id: 'guard-001',
      pscId: defaultPscId,
      firstName: 'Emeka',
      lastName: 'Okafor',
      employeeReferenceNumber: 'EMP-SF-0042',
      phone: '+2348022223333',
      email: 'emeka.okafor@example.com',
      address: 'Block 4, Flat 2, Agege, Lagos',
      employmentStatus: EmploymentStatus.ACTIVE,
      vettingStatus: VettingStatus.VETTED,
      guarantor: {
        fullName: 'Alhaji Musa Bello',
        phone: '+2348033334444',
        email: 'musa.bello@example.com',
        address: '12 Airport Road, Ikeja, Lagos',
        relationship: 'Uncle',
      },
      licence: {
        licenceNumber: 'NSCDC/GRD/2023/45892',
        issuingAuthority: 'NSCDC',
        issueDate: new Date('2023-01-15'),
        expiryDate: new Date(Date.now() + 180 * 24 * 60 * 60 * 1000), // Valid for 6 months
        documentUrl: 'https://cdn.ddsafe.ng/licences/grd-45892.pdf',
      },
      trainings: [
        {
          id: 'tr-01',
          courseTitle: 'Perimeter Security & Access Control',
          institution: 'DDSafe Academy',
          certificationDate: new Date('2024-03-10'),
          expiryDate: new Date('2026-03-10'),
        },
      ],
      equipment: [
        {
          id: 'eq-01',
          itemName: 'Motorola Walkie-Talkie',
          serialNumber: 'SN-RAD-8812',
          dateIssued: new Date('2026-01-10'),
          status: EquipmentStatus.ISSUED,
        },
      ],
      deploymentHistory: [
        {
          id: 'dep-01',
          estateId: 'estate-oderasafe',
          estateName: 'OderaSafe Estate',
          siteName: 'Main Gate',
          postName: 'North Gate Post',
          startDate: new Date('2026-02-01'),
        },
      ],
      scorecards: [
        {
          id: 'sc-01',
          reviewPeriod: '2026-Q3',
          rating: 4.8,
          attendanceScorePercent: 99.0,
          incidentHandlingScorePercent: 96.0,
          reviewerName: 'Operations Lead',
          createdAt: new Date(),
        },
      ],
      payroll: {
        basicSalary: 85000,
        allowances: 15000,
        housingAllowance: 10000,
        transportAllowance: 5000,
        otherAllowances: 0,
        bankName: 'First Bank of Nigeria',
        bankCode: '011',
        accountNumber: '3098765432',
        accountName: 'Emeka Sunday Okafor',
        pfaName: 'Stanbic IBTC Pension Managers',
        rsaPin: 'PEN100998877661',
        taxId: 'TIN-10998877-0001',
      },
      isEligibleForDeployment: true,
      ineligibilityReasons: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    // Seed a second guard with an expired licence to showcase the eligibility engine
    const seedGuard2: GuardProfile = {
      id: 'guard-002',
      pscId: defaultPscId,
      firstName: 'Sunday',
      lastName: 'Balogun',
      employeeReferenceNumber: 'EMP-SF-0043',
      phone: '+2348077778888',
      email: 'sunday.balogun@example.com',
      address: '22 Ikorodu Road, Lagos',
      employmentStatus: EmploymentStatus.ACTIVE,
      vettingStatus: VettingStatus.PENDING_VETTING,
      guarantor: {
        fullName: 'Mrs Funke Balogun',
        phone: '+2348099990000',
        address: '22 Ikorodu Road, Lagos',
        relationship: 'Mother',
      },
      licence: {
        licenceNumber: 'NSCDC/GRD/2021/11029',
        issuingAuthority: 'NSCDC',
        issueDate: new Date('2021-01-01'),
        expiryDate: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), // Expired 30 days ago
      },
      trainings: [],
      equipment: [],
      deploymentHistory: [],
      scorecards: [],
      isEligibleForDeployment: false,
      ineligibilityReasons: [
        'Security licence has expired on ' + new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toDateString(),
        'Background vetting is still PENDING_VETTING',
      ],
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.guards.set(seedGuard1.id, seedGuard1);
    this.guards.set(seedGuard2.id, seedGuard2);
  }

  /**
   * Deployment eligibility engine:
   * Enforces rules from lines 136-140 of ddsafe-PSC.txt.
   */
  evaluateDeploymentEligibility(
    employmentStatus: EmploymentStatus,
    vettingStatus: VettingStatus,
    licenceExpiryDate: Date,
  ): { isEligible: boolean; reasons: string[] } {
    const reasons: string[] = [];
    const now = new Date();

    if (employmentStatus !== EmploymentStatus.ACTIVE) {
      reasons.push(`Employment status is ${employmentStatus} (must be ACTIVE)`);
    }

    if (vettingStatus !== VettingStatus.VETTED) {
      reasons.push(`Background vetting status is ${vettingStatus} (must be VETTED)`);
    }

    if (!licenceExpiryDate || new Date(licenceExpiryDate) <= now) {
      reasons.push(
        `Security licence is missing or expired (Expiry: ${
          licenceExpiryDate ? new Date(licenceExpiryDate).toISOString().split('T')[0] : 'None'
        })`,
      );
    }

    return {
      isEligible: reasons.length === 0,
      reasons,
    };
  }

  private toPrismaEmploymentStatus(
    status: EmploymentStatus,
  ): 'ACTIVE' | 'ON_LEAVE' | 'SUSPENDED' | 'TERMINATED' {
    switch (status) {
      case EmploymentStatus.ACTIVE:
        return 'ACTIVE';
      case EmploymentStatus.SUSPENDED:
        return 'SUSPENDED';
      case EmploymentStatus.TERMINATED:
        return 'TERMINATED';
      default:
        return 'ON_LEAVE';
    }
  }

  private mapFromDb(dbGuard: any): GuardProfile {
    const cached = this.guards.get(dbGuard.id);
    const employmentStatus =
      cached?.employmentStatus ||
      (dbGuard.employmentStatus as EmploymentStatus) ||
      EmploymentStatus.ACTIVE;
    const vettingStatus = cached?.vettingStatus || VettingStatus.VETTED;
    const licenceExpiryDate = dbGuard.licenceExpiryDate || new Date();
    const eligibility = this.evaluateDeploymentEligibility(
      employmentStatus,
      vettingStatus,
      licenceExpiryDate,
    );

    return {
      id: dbGuard.id,
      pscId: dbGuard.pscId,
      firstName: dbGuard.firstName,
      lastName: dbGuard.lastName,
      employeeReferenceNumber: dbGuard.employeeReferenceNumber,
      phone: dbGuard.phone,
      email: dbGuard.email || undefined,
      address: dbGuard.address,
      employmentStatus,
      vettingStatus,
      guarantor: {
        fullName: dbGuard.guarantorName || 'Guarantor',
        phone: dbGuard.guarantorPhone || '',
        email: dbGuard.guarantorEmail || undefined,
        address: dbGuard.guarantorAddress || '',
        relationship: dbGuard.guarantorRelationship || '',
      },
      licence: {
        licenceNumber: dbGuard.licenceNumber || '',
        issuingAuthority: dbGuard.licenceIssuingAuthority || 'NSCDC',
        issueDate: dbGuard.licenceIssueDate || new Date(),
        expiryDate: licenceExpiryDate,
      },
      trainings: (dbGuard.trainingRecords as TrainingRecord[]) || cached?.trainings || [],
      equipment: (dbGuard.equipmentIssued as EquipmentRecord[]) || cached?.equipment || [],
      deploymentHistory: cached?.deploymentHistory || [],
      scorecards:
        (dbGuard.performanceScorecards as ScorecardRecord[]) || cached?.scorecards || [],
      payroll:
        dbGuard.basicSalary !== undefined && dbGuard.basicSalary !== null
          ? {
              basicSalary: Number(dbGuard.basicSalary),
              housingAllowance: Number(dbGuard.housingAllowance || 0),
              transportAllowance: Number(dbGuard.transportAllowance || 0),
              otherAllowances: Number(dbGuard.otherAllowances || 0),
              allowances:
                Number(dbGuard.housingAllowance || 0) +
                Number(dbGuard.transportAllowance || 0) +
                Number(dbGuard.otherAllowances || 0),
              bankName: dbGuard.bankName || '',
              bankCode: dbGuard.bankCode || undefined,
              accountNumber: dbGuard.accountNumber || '',
              accountName: dbGuard.accountName || '',
              pfaName: dbGuard.pfaName || undefined,
              rsaPin: dbGuard.rsaPin || undefined,
              taxId: dbGuard.taxId || undefined,
            }
          : cached?.payroll,
      isEligibleForDeployment: eligibility.isEligible,
      ineligibilityReasons: eligibility.reasons,
      createdAt: dbGuard.createdAt,
      updatedAt: dbGuard.updatedAt,
    };
  }

  async createGuard(pscId: string, dto: CreateGuardDto): Promise<GuardProfile> {
    if (this.prisma?.isDbConnected) {
      try {
        const duplicate = await this.prisma.pscGuard.findFirst({
          where: {
            pscId,
            OR: [
              { employeeReferenceNumber: dto.employeeReferenceNumber },
              { phone: dto.phone },
              ...(dto.email ? [{ email: dto.email.toLowerCase() }] : []),
            ],
          },
        });
        if (duplicate) {
          throw new ConflictException(
            'Guard with this employee reference, phone, or email already exists in this PSC',
          );
        }
      } catch (err) {
        if (err instanceof ConflictException) throw err;
      }
    }

    // 1. Prevent duplicate employee reference, phone, or email
    for (const g of this.guards.values()) {
      if (g.pscId === pscId) {
        if (g.employeeReferenceNumber === dto.employeeReferenceNumber) {
          throw new ConflictException(
            `Guard with employee reference number ${dto.employeeReferenceNumber} already exists`,
          );
        }
        if (g.phone === dto.phone) {
          throw new ConflictException(`Guard with phone number ${dto.phone} already exists`);
        }
        if (dto.email && g.email && g.email.toLowerCase() === dto.email.toLowerCase()) {
          throw new ConflictException(`Guard with email ${dto.email} already exists`);
        }
      }
    }

    const employmentStatus = dto.employmentStatus || EmploymentStatus.ACTIVE;
    const vettingStatus = dto.vettingStatus || VettingStatus.VETTED;
    const licenceExpiryDate = new Date(dto.licence.expiryDate);

    const eligibility = this.evaluateDeploymentEligibility(
      employmentStatus,
      vettingStatus,
      licenceExpiryDate,
    );

    const id = `guard-${Date.now()}`;
    const newGuard: GuardProfile = {
      id,
      pscId,
      firstName: dto.firstName,
      lastName: dto.lastName,
      employeeReferenceNumber: dto.employeeReferenceNumber,
      phone: dto.phone,
      email: dto.email,
      address: dto.address,
      employmentStatus,
      vettingStatus,
      guarantor: dto.guarantor,
      licence: {
        licenceNumber: dto.licence.licenceNumber,
        issuingAuthority: dto.licence.issuingAuthority,
        issueDate: new Date(dto.licence.issueDate),
        expiryDate: licenceExpiryDate,
        documentUrl: dto.licence.documentUrl,
      },
      trainings: [],
      equipment: [],
      deploymentHistory: [],
      scorecards: [],
      payroll: dto.payroll,
      isEligibleForDeployment: eligibility.isEligible,
      ineligibilityReasons: eligibility.reasons,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.guards.set(id, newGuard);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscGuard.create({
          data: {
            id,
            pscId,
            firstName: newGuard.firstName,
            lastName: newGuard.lastName,
            employeeReferenceNumber: newGuard.employeeReferenceNumber,
            phone: newGuard.phone,
            email: newGuard.email,
            address: newGuard.address,
            employmentStatus: this.toPrismaEmploymentStatus(employmentStatus),
            licenceNumber: newGuard.licence.licenceNumber,
            licenceIssuingAuthority: newGuard.licence.issuingAuthority,
            licenceIssueDate: newGuard.licence.issueDate,
            licenceExpiryDate: newGuard.licence.expiryDate,
            isEligibleForDeployment: newGuard.isEligibleForDeployment,
            guarantorName: newGuard.guarantor.fullName,
            guarantorPhone: newGuard.guarantor.phone,
            guarantorEmail: newGuard.guarantor.email,
            guarantorAddress: newGuard.guarantor.address,
            guarantorRelationship: newGuard.guarantor.relationship,
            basicSalary: newGuard.payroll?.basicSalary ?? 0,
            housingAllowance: newGuard.payroll?.housingAllowance ?? 0,
            transportAllowance: newGuard.payroll?.transportAllowance ?? 0,
            otherAllowances:
              newGuard.payroll?.otherAllowances ??
              (newGuard.payroll?.housingAllowance === undefined &&
              newGuard.payroll?.transportAllowance === undefined
                ? newGuard.payroll?.allowances ?? 0
                : 0),
            bankName: newGuard.payroll?.bankName ?? null,
            bankCode: newGuard.payroll?.bankCode ?? null,
            accountNumber: newGuard.payroll?.accountNumber ?? null,
            accountName: newGuard.payroll?.accountName ?? null,
            pfaName: newGuard.payroll?.pfaName ?? null,
            rsaPin: newGuard.payroll?.rsaPin ?? null,
            taxId: newGuard.payroll?.taxId ?? null,
            equipmentIssued: newGuard.equipment as any,
            trainingRecords: newGuard.trainings as any,
            performanceScorecards: newGuard.scorecards as any,
          },
        });
      } catch {
        // Fallback
      }
    }

    return newGuard;
  }

  private buildInvitePrefix(pscId: string): string {
    const cleanCode =
      pscId
        .replace(/^psc-/i, '')
        .replace(/[^a-zA-Z0-9]/g, '')
        .toUpperCase()
        .slice(0, 8) || 'DEFAULT';
    return `INV-PSC-${cleanCode}`;
  }

  private async getStoredInviteToken(pscId: string): Promise<string | null> {
    if (this.prisma?.isDbConnected) {
      try {
        const company = await this.prisma.pscCompany.findUnique({
          where: { id: pscId },
          select: { guardInviteToken: true },
        });
        if (company?.guardInviteToken) {
          this.inviteTokens.set(pscId, company.guardInviteToken);
          return company.guardInviteToken;
        }
      } catch {
        // Fallback to in-memory cache
      }
    }
    return this.inviteTokens.get(pscId) || null;
  }

  private async persistInviteToken(pscId: string, inviteToken: string): Promise<void> {
    this.inviteTokens.set(pscId, inviteToken);
    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscCompany.update({
          where: { id: pscId },
          data: { guardInviteToken: inviteToken },
        });
      } catch {
        // Fallback when company row doesn't exist in mock/offline mode
      }
    }
  }

  async getOrGenerateInviteToken(
    pscId: string,
  ): Promise<{ pscId: string; inviteToken: string }> {
    const existing = await this.getStoredInviteToken(pscId);
    if (existing) {
      return { pscId, inviteToken: existing };
    }
    const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
    const inviteToken = `${this.buildInvitePrefix(pscId)}-${suffix}`;
    await this.persistInviteToken(pscId, inviteToken);
    return { pscId, inviteToken };
  }

  async rotateInviteToken(
    pscId: string,
  ): Promise<{ pscId: string; inviteToken: string; rotatedAt: Date }> {
    const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    const inviteToken = `${this.buildInvitePrefix(pscId)}-${suffix}`;
    await this.persistInviteToken(pscId, inviteToken);
    return { pscId, inviteToken, rotatedAt: new Date() };
  }

  async selfOnboard(pscId: string, dto: GuardSelfOnboardDto): Promise<GuardProfile> {
    // Basic verification of invite code
    if (!dto.inviteToken.startsWith('INV-')) {
      throw new BadRequestException('Invalid or expired guard onboarding invite token');
    }
    const storedToken = await this.getStoredInviteToken(pscId);
    if (storedToken && dto.inviteToken !== storedToken) {
      throw new BadRequestException('Invalid or revoked guard onboarding invite token');
    }

    const employeeRef = `EMP-${Date.now().toString().slice(-6)}`;
    const employmentStatus = EmploymentStatus.PROBATION;
    const vettingStatus = VettingStatus.PENDING_VETTING;
    const licenceExpiryDate = new Date(dto.licence.expiryDate);

    const eligibility = this.evaluateDeploymentEligibility(
      employmentStatus,
      vettingStatus,
      licenceExpiryDate,
    );

    const id = `guard-${Date.now()}`;
    const newGuard: GuardProfile = {
      id,
      pscId,
      firstName: dto.firstName,
      lastName: dto.lastName,
      employeeReferenceNumber: employeeRef,
      phone: dto.phone,
      email: dto.email,
      address: dto.address,
      employmentStatus,
      vettingStatus,
      guarantor: dto.guarantor,
      licence: {
        licenceNumber: dto.licence.licenceNumber,
        issuingAuthority: dto.licence.issuingAuthority,
        issueDate: new Date(dto.licence.issueDate),
        expiryDate: licenceExpiryDate,
      },
      trainings: [],
      equipment: [],
      deploymentHistory: [],
      scorecards: [],
      isEligibleForDeployment: eligibility.isEligible,
      ineligibilityReasons: eligibility.reasons,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.guards.set(id, newGuard);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscGuard.create({
          data: {
            id,
            pscId,
            firstName: newGuard.firstName,
            lastName: newGuard.lastName,
            employeeReferenceNumber: newGuard.employeeReferenceNumber,
            phone: newGuard.phone,
            email: newGuard.email,
            address: newGuard.address,
            employmentStatus: this.toPrismaEmploymentStatus(employmentStatus),
            licenceNumber: newGuard.licence.licenceNumber,
            licenceIssuingAuthority: newGuard.licence.issuingAuthority,
            licenceIssueDate: newGuard.licence.issueDate,
            licenceExpiryDate: newGuard.licence.expiryDate,
            isEligibleForDeployment: newGuard.isEligibleForDeployment,
            guarantorName: newGuard.guarantor.fullName,
            guarantorPhone: newGuard.guarantor.phone,
            guarantorEmail: newGuard.guarantor.email,
            guarantorAddress: newGuard.guarantor.address,
            guarantorRelationship: newGuard.guarantor.relationship,
            basicSalary: newGuard.payroll?.basicSalary ?? 0,
            housingAllowance: newGuard.payroll?.housingAllowance ?? 0,
            transportAllowance: newGuard.payroll?.transportAllowance ?? 0,
            otherAllowances:
              newGuard.payroll?.otherAllowances ??
              (newGuard.payroll?.housingAllowance === undefined &&
              newGuard.payroll?.transportAllowance === undefined
                ? newGuard.payroll?.allowances ?? 0
                : 0),
            bankName: newGuard.payroll?.bankName ?? null,
            bankCode: newGuard.payroll?.bankCode ?? null,
            accountNumber: newGuard.payroll?.accountNumber ?? null,
            accountName: newGuard.payroll?.accountName ?? null,
            pfaName: newGuard.payroll?.pfaName ?? null,
            rsaPin: newGuard.payroll?.rsaPin ?? null,
            taxId: newGuard.payroll?.taxId ?? null,
            equipmentIssued: newGuard.equipment as any,
            trainingRecords: newGuard.trainings as any,
            performanceScorecards: newGuard.scorecards as any,
          },
        });
      } catch {
        // Fallback
      }
    }

    return newGuard;
  }

  private async loadGuardsForPsc(pscId: string): Promise<GuardProfile[]> {
    const merged = new Map<string, GuardProfile>();

    if (this.prisma?.isDbConnected) {
      try {
        const dbGuards = await this.prisma.pscGuard.findMany({
          where: { pscId },
          orderBy: { createdAt: 'desc' },
        });
        for (const dbGuard of dbGuards) {
          const mapped = this.mapFromDb(dbGuard);
          merged.set(mapped.id, mapped);
          this.guards.set(mapped.id, mapped);
        }
      } catch {
        // Fallback to in-memory
      }
    }

    for (const guard of this.guards.values()) {
      if (guard.pscId === pscId && !merged.has(guard.id)) {
        const eligibility = this.evaluateDeploymentEligibility(
          guard.employmentStatus,
          guard.vettingStatus,
          guard.licence.expiryDate,
        );
        guard.isEligibleForDeployment = eligibility.isEligible;
        guard.ineligibilityReasons = eligibility.reasons;
        merged.set(guard.id, guard);
      }
    }

    return Array.from(merged.values());
  }

  async listGuards(
    pscId: string,
    query: Partial<QueryGuardDto> = {},
  ): Promise<{ guards: GuardProfile[]; total: number; page: number; limit: number }> {
    let list: GuardProfile[];

    if (this.prisma?.isDbConnected) {
      const merged = new Map<string, GuardProfile>();
      try {
        const where: Record<string, any> = { pscId };
        if (query.employmentStatus) {
          where.employmentStatus = this.toPrismaEmploymentStatus(
            query.employmentStatus,
          );
        }
        if (query.search) {
          const q = query.search.trim();
          where.OR = [
            { firstName: { contains: q, mode: 'insensitive' } },
            { lastName: { contains: q, mode: 'insensitive' } },
            { employeeReferenceNumber: { contains: q, mode: 'insensitive' } },
            { phone: { contains: q } },
          ];
        }

        const dbGuards = await this.prisma.pscGuard.findMany({
          where,
          orderBy: { createdAt: 'desc' },
        });
        for (const dbGuard of dbGuards) {
          const mapped = this.mapFromDb(dbGuard);
          merged.set(mapped.id, mapped);
          this.guards.set(mapped.id, mapped);
        }
      } catch {
        // Fallback to in-memory
      }

      for (const guard of this.guards.values()) {
        if (guard.pscId === pscId && !merged.has(guard.id)) {
          const eligibility = this.evaluateDeploymentEligibility(
            guard.employmentStatus,
            guard.vettingStatus,
            guard.licence.expiryDate,
          );
          guard.isEligibleForDeployment = eligibility.isEligible;
          guard.ineligibilityReasons = eligibility.reasons;
          merged.set(guard.id, guard);
        }
      }

      list = Array.from(merged.values());
    } else {
      list = await this.loadGuardsForPsc(pscId);
    }

    // Filter by employment status
    if (query.employmentStatus) {
      list = list.filter((g) => g.employmentStatus === query.employmentStatus);
    }

    // Filter by vetting status
    if (query.vettingStatus) {
      list = list.filter((g) => g.vettingStatus === query.vettingStatus);
    }

    // Filter by deployment eligibility
    if (query.isEligibleForDeployment !== undefined) {
      list = list.filter((g) => g.isEligibleForDeployment === query.isEligibleForDeployment);
    }

    // Search query
    if (query.search) {
      const q = query.search.toLowerCase();
      list = list.filter(
        (g) =>
          g.firstName.toLowerCase().includes(q) ||
          g.lastName.toLowerCase().includes(q) ||
          g.employeeReferenceNumber.toLowerCase().includes(q) ||
          g.phone.includes(q),
      );
    }

    const total = list.length;
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;
    const paginated = list.slice(skip, skip + limit);

    return { guards: paginated, total, page, limit };
  }

  async findByIds(pscId: string, guardIds: string[]): Promise<GuardProfile[]> {
    const uniqueIds = Array.from(new Set(guardIds.filter(Boolean)));
    if (uniqueIds.length === 0) {
      return [];
    }

    const resultMap = new Map<string, GuardProfile>();
    const missingIds: string[] = [];

    for (const id of uniqueIds) {
      const cached = this.guards.get(id);
      if (cached && cached.pscId === pscId) {
        resultMap.set(id, cached);
      } else {
        missingIds.push(id);
      }
    }

    if (missingIds.length > 0 && this.prisma?.isDbConnected) {
      try {
        const dbGuards = await this.prisma.pscGuard.findMany({
          where: { pscId, id: { in: missingIds } },
        });
        for (const dbGuard of dbGuards) {
          const mapped = this.mapFromDb(dbGuard);
          this.guards.set(mapped.id, mapped);
          resultMap.set(mapped.id, mapped);
        }
      } catch {
        // Fallback to in-memory
      }
    }

    return uniqueIds
      .map((id) => resultMap.get(id))
      .filter((g): g is GuardProfile => Boolean(g));
  }

  async findById(pscId: string, guardId: string): Promise<GuardProfile> {
    const cached = this.guards.get(guardId);
    if (cached && cached.pscId === pscId) {
      return cached;
    }

    if (this.prisma?.isDbConnected) {
      try {
        const dbGuard = await this.prisma.pscGuard.findFirst({
          where: { id: guardId, pscId },
        });
        if (dbGuard) {
          const mapped = this.mapFromDb(dbGuard);
          this.guards.set(mapped.id, mapped);
          return mapped;
        }
      } catch {
        // Fallback to in-memory
      }
    }

    throw new NotFoundException(`Guard with ID ${guardId} not found in this PSC`);
  }

  async issueEquipment(
    pscId: string,
    guardId: string,
    dto: IssueEquipmentDto,
  ): Promise<GuardProfile> {
    const guard = await this.findById(pscId, guardId);

    const record: EquipmentRecord = {
      id: `eq-${Date.now()}`,
      itemName: dto.itemName,
      serialNumber: dto.serialNumber,
      dateIssued: new Date(dto.dateIssued),
      status: EquipmentStatus.ISSUED,
      notes: dto.notes,
    };

    guard.equipment.push(record);
    guard.updatedAt = new Date();
    this.guards.set(guardId, guard);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscGuard.update({
          where: { id: guardId },
          data: { equipmentIssued: guard.equipment as any },
        });
      } catch {
        // Fallback
      }
    }

    return guard;
  }

  async returnEquipment(
    pscId: string,
    guardId: string,
    equipmentId: string,
    dto: ReturnEquipmentDto,
  ): Promise<GuardProfile> {
    const guard = await this.findById(pscId, guardId);
    const equip = guard.equipment.find((e) => e.id === equipmentId);

    if (!equip) {
      throw new NotFoundException(`Equipment with ID ${equipmentId} not assigned to this guard`);
    }

    equip.status = dto.status;
    equip.dateReturned = new Date(dto.dateReturned);
    if (dto.notes) {
      equip.notes = equip.notes ? `${equip.notes} | ${dto.notes}` : dto.notes;
    }

    guard.updatedAt = new Date();
    this.guards.set(guardId, guard);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscGuard.update({
          where: { id: guardId },
          data: { equipmentIssued: guard.equipment as any },
        });
      } catch {
        // Fallback
      }
    }

    return guard;
  }

  async addTraining(
    pscId: string,
    guardId: string,
    dto: RecordTrainingDto,
  ): Promise<GuardProfile> {
    const guard = await this.findById(pscId, guardId);

    const training: TrainingRecord = {
      id: `tr-${Date.now()}`,
      courseTitle: dto.courseTitle,
      institution: dto.institution,
      certificationDate: new Date(dto.certificationDate),
      expiryDate: dto.expiryDate ? new Date(dto.expiryDate) : undefined,
      certificateUrl: dto.certificateUrl,
    };

    guard.trainings.push(training);
    guard.updatedAt = new Date();
    this.guards.set(guardId, guard);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscGuard.update({
          where: { id: guardId },
          data: { trainingRecords: guard.trainings as any },
        });
      } catch {
        // Fallback
      }
    }

    return guard;
  }

  async listAllTrainings(
    pscId: string,
    query: { guardId?: string; status?: string; search?: string } = {},
  ) {
    let guards: GuardProfile[];
    if (query.guardId) {
      try {
        guards = [await this.findById(pscId, query.guardId)];
      } catch (err) {
        if (err instanceof NotFoundException) {
          return [];
        }
        throw err;
      }
    } else {
      guards = await this.loadGuardsForPsc(pscId);
    }
    const now = new Date();
    const normalizedSearch = query.search?.trim().toLowerCase();
    const normalizedStatus = query.status?.trim().toUpperCase();

    const flattened = guards.flatMap((guard) => {
      if (query.guardId && guard.id !== query.guardId) {
        return [];
      }
      const guardName = `${guard.firstName} ${guard.lastName}`.trim();
      return (guard.trainings || []).map((t) => {
        const isExpired = Boolean(
          t.expiryDate && new Date(t.expiryDate).getTime() < now.getTime(),
        );
        const computedStatus = isExpired ? 'EXPIRED' : 'VALID';
        return {
          ...t,
          guardId: guard.id,
          guardName,
          employeeReferenceNumber: guard.employeeReferenceNumber,
          status: computedStatus,
        };
      });
    });

    return flattened
      .filter((item) => {
        if (normalizedStatus && item.status !== normalizedStatus) {
          return false;
        }
        if (normalizedSearch) {
          const haystack = [
            item.courseTitle,
            item.institution,
            item.guardName,
            item.employeeReferenceNumber,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(normalizedSearch)) {
            return false;
          }
        }
        return true;
      })
      .sort(
        (a, b) =>
          new Date(b.certificationDate).getTime() -
          new Date(a.certificationDate).getTime(),
      );
  }

  async addScorecard(
    pscId: string,
    guardId: string,
    dto: RecordScorecardDto,
  ): Promise<GuardProfile> {
    const guard = await this.findById(pscId, guardId);

    const scorecard: ScorecardRecord = {
      id: `sc-${Date.now()}`,
      reviewPeriod: dto.reviewPeriod,
      rating: dto.rating,
      attendanceScorePercent: dto.attendanceScorePercent,
      incidentHandlingScorePercent: dto.incidentHandlingScorePercent,
      comments: dto.comments,
      reviewerName: dto.reviewerName,
      createdAt: new Date(),
    };

    guard.scorecards.push(scorecard);
    guard.updatedAt = new Date();
    this.guards.set(guardId, guard);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscGuard.update({
          where: { id: guardId },
          data: { performanceScorecards: guard.scorecards as any },
        });
      } catch {
        // Fallback
      }
    }

    return guard;
  }

  async getIneligibleGuardsReport(pscId: string): Promise<GuardProfile[]> {
    const all = await this.loadGuardsForPsc(pscId);
    return all.filter((g) => !g.isEligibleForDeployment);
  }

  async listAllGuards(pscId: string): Promise<GuardProfile[]> {
    return this.loadGuardsForPsc(pscId);
  }

  async updateEmploymentStatus(
    pscId: string,
    guardId: string,
    employmentStatus: EmploymentStatus,
  ): Promise<GuardProfile> {
    const guard = await this.findById(pscId, guardId);
    guard.employmentStatus = employmentStatus;
    const eligibility = this.evaluateDeploymentEligibility(
      guard.employmentStatus,
      guard.vettingStatus,
      guard.licence.expiryDate,
    );
    guard.isEligibleForDeployment = eligibility.isEligible;
    guard.ineligibilityReasons = eligibility.reasons;
    guard.updatedAt = new Date();
    this.guards.set(guardId, guard);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscGuard
        .update({
          where: { id: guardId },
          data: {
            employmentStatus: this.toPrismaEmploymentStatus(employmentStatus),
            isEligibleForDeployment: eligibility.isEligible,
          },
        })
        .catch(() => {});
    }

    return guard;
  }

  async listApplications(
    pscId: string,
    query: Partial<QueryGuardApplicationsDto> = {},
  ): Promise<{ applications: GuardProfile[]; total: number; page: number; limit: number }> {
    const targetVettingStatus = query.vettingStatus ?? VettingStatus.PENDING_VETTING;
    let list = await this.loadGuardsForPsc(pscId);

    list = list.filter((g) => g.vettingStatus === targetVettingStatus);

    if (query.search) {
      const q = query.search.toLowerCase();
      list = list.filter(
        (g) =>
          g.firstName.toLowerCase().includes(q) ||
          g.lastName.toLowerCase().includes(q) ||
          g.employeeReferenceNumber.toLowerCase().includes(q) ||
          g.phone.includes(q),
      );
    }

    const total = list.length;
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    return {
      applications: list.slice(skip, skip + limit),
      total,
      page,
      limit,
    };
  }

  async approveApplication(
    pscId: string,
    guardId: string,
    dto: ApproveGuardApplicationDto = {},
    reviewedBy: string = 'hr.manager@secureforce.ng',
  ): Promise<GuardProfile> {
    const guard = await this.findById(pscId, guardId);

    guard.vettingStatus = VettingStatus.VETTED;
    guard.employmentStatus = dto.employmentStatus ?? EmploymentStatus.ACTIVE;
    guard.rejectionReason = undefined;
    guard.reviewedBy = reviewedBy;
    guard.reviewedAt = new Date();

    const eligibility = this.evaluateDeploymentEligibility(
      guard.employmentStatus,
      guard.vettingStatus,
      guard.licence.expiryDate,
    );
    guard.isEligibleForDeployment = eligibility.isEligible;
    guard.ineligibilityReasons = eligibility.reasons;
    guard.updatedAt = new Date();
    this.guards.set(guardId, guard);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscGuard
        .update({
          where: { id: guardId },
          data: {
            employmentStatus: this.toPrismaEmploymentStatus(guard.employmentStatus),
            isEligibleForDeployment: eligibility.isEligible,
          },
        })
        .catch(() => {});
    }

    return guard;
  }

  async rejectApplication(
    pscId: string,
    guardId: string,
    dto: RejectGuardApplicationDto,
    reviewedBy: string = 'hr.manager@secureforce.ng',
  ): Promise<GuardProfile> {
    const guard = await this.findById(pscId, guardId);

    guard.vettingStatus = VettingStatus.REJECTED;
    guard.employmentStatus = EmploymentStatus.INACTIVE;
    guard.rejectionReason = dto.reason;
    guard.reviewedBy = reviewedBy;
    guard.reviewedAt = new Date();

    const eligibility = this.evaluateDeploymentEligibility(
      guard.employmentStatus,
      guard.vettingStatus,
      guard.licence.expiryDate,
    );
    guard.isEligibleForDeployment = eligibility.isEligible;
    guard.ineligibilityReasons = eligibility.reasons;
    guard.updatedAt = new Date();
    this.guards.set(guardId, guard);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscGuard
        .update({
          where: { id: guardId },
          data: {
            employmentStatus: this.toPrismaEmploymentStatus(guard.employmentStatus),
            isEligibleForDeployment: false,
          },
        })
        .catch(() => {});
    }

    return guard;
  }
}
