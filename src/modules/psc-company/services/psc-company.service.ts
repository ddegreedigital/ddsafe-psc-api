import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import * as crypto from 'crypto';
import { NotificationEvents } from '../../notifications/events/notification-events';
import { TtlCache } from '../../../common/cache/ttl-cache';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { AuthService } from '../../auth/services/auth.service';
import {
  RegisterPscDto,
  ActivateProductDto,
  UpdatePscProfileDto,
} from '../dto/register-psc.dto';
import { VerifyPscCacDto } from '../dto/qoreid.dto';
import {
  QoreIdCacVerificationRecord,
  QoreIdWebhookEvent,
} from '../interfaces/qoreid.interface';
import { QoreIdService } from './qoreid.service';
import {
  GrantStatus,
  PscVerificationStatus,
} from '../../../common/enums/status.enum';
import { EstateSyncService } from '../../psc-integration/services/estate-sync.service';
import {
  GRANTS_PORT,
  IGrantsPort,
} from '../../grants/interfaces/grants-port.interface';

export interface PscComplianceDocument {
  name: string;
  url: string;
  expiryDate?: string;
}

export interface PscCompany {
  id: string;
  legalCompanyName: string;
  tradingName?: string;
  companyRegistrationNumber: string;
  nscdcLicenceNumber: string;
  nscdcLicenceExpiryDate?: string;
  nscdcVerificationStatus?: 'PENDING' | 'VERIFIED' | 'REJECTED';
  complianceDocuments?: PscComplianceDocument[];
  businessEmail: string;
  businessPhone: string;
  country: string;
  state: string;
  city: string;
  businessAddress: string;
  companyColor?: string;
  logoUrl?: string;
  verificationStatus: PscVerificationStatus;
  verificationProvider?: string;
  verificationProviderRef?: string;
  cacVerification?: QoreIdCacVerificationRecord;
  activeEstateCount: number;
  eligibleForMultiSite: boolean;
  recommendedTooling?: string;
  eligibilityCheckedAt?: Date;
  isActivated: boolean;
  createdAt: Date;
  adminUser?: Record<string, unknown>;
  identityOnboarding?: Record<string, unknown>;
}

@Injectable()
export class PscCompanyService {
  private readonly logger = new Logger(PscCompanyService.name);
  private companies: Map<string, PscCompany> = new Map();
  private readonly companyCache = new TtlCache<string, PscCompany>(500, 30_000);
  private companyMeta: Map<
    string,
    {
      nscdcLicenceExpiryDate?: string;
      nscdcVerificationStatus?: 'PENDING' | 'VERIFIED' | 'REJECTED';
      complianceDocuments?: PscComplianceDocument[];
    }
  > = new Map();
  private readonly minQualifyingEstates: number;
  private readonly qoreIdService: QoreIdService;

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    @Optional() qoreIdService?: QoreIdService,
    @Optional() private readonly estateSyncService?: EstateSyncService,
    @Optional() @Inject(GRANTS_PORT) private readonly grantsPort?: IGrantsPort,
    @Optional() private readonly eventEmitter?: EventEmitter2,
  ) {
    this.qoreIdService = qoreIdService || new QoreIdService(this.configService);
    this.minQualifyingEstates = Number(
      this.configService.get<number>('MIN_QUALIFYING_ESTATES', 3),
    );

    const seedCompany: PscCompany = {
      id: 'psc-secureforce-001',
      legalCompanyName: 'SecureForce Security Services Ltd',
      tradingName: 'SecureForce PSC',
      companyRegistrationNumber: 'RC-1234567',
      nscdcLicenceNumber: 'NSCDC/SEC/2024/9981',
      businessEmail: 'contact@secureforce.ng',
      businessPhone: '+2348012345678',
      country: 'Nigeria',
      state: 'Lagos',
      city: 'Ikeja',
      businessAddress: 'Plot 14, Commercial Avenue, Ikeja',
      companyColor: '#1A365D',
      verificationStatus: PscVerificationStatus.VERIFIED,
      verificationProvider: 'QoreId',
      verificationProviderRef: 'QORE-CAC-SEED-001',
      activeEstateCount: 3,
      eligibleForMultiSite: true,
      eligibilityCheckedAt: new Date(),
      isActivated: true,
      createdAt: new Date(),
    };
    this.companies.set(seedCompany.id, seedCompany);
  }

  async register(dto: RegisterPscDto): Promise<PscCompany> {
    if (!dto.termsAccepted || !dto.privacyPolicyAccepted) {
      throw new BadRequestException(
        'Terms of Service and Privacy Policy must be accepted',
      );
    }

    if (
      dto.adminPasswordConfirmation !== undefined &&
      dto.adminPasswordConfirmation !== dto.adminPassword
    ) {
      throw new BadRequestException(
        'Password confirmation does not match adminPassword',
      );
    }

    if (this.prisma.isDbConnected) {
      const [existingCompany] = await Promise.all([
        this.prisma.pscCompany.findFirst({
          where: {
            OR: [
              { companyRegistrationNumber: dto.companyRegistrationNumber },
              { businessEmail: dto.businessEmail.toLowerCase() },
            ],
          },
        }),
        this.authService.ensureEmailAvailableAcrossTables(dto.adminEmail),
      ]);
      if (existingCompany) {
        throw new ConflictException(
          'Company with this registration number or business email already exists',
        );
      }
    } else {
      await this.authService.ensureEmailAvailableAcrossTables(dto.adminEmail);
      for (const comp of this.companies.values()) {
        if (
          comp.companyRegistrationNumber === dto.companyRegistrationNumber ||
          comp.businessEmail.toLowerCase() === dto.businessEmail.toLowerCase()
        ) {
          throw new ConflictException(
            'Company with this registration number or business email already exists',
          );
        }
      }
    }

    const id = `psc-${crypto.randomUUID()}`;
    const cacRecord = this.qoreIdService.initiateCacVerification({
      pscId: id,
      regNumber: dto.companyRegistrationNumber,
      legalCompanyName: dto.legalCompanyName,
    });

    const newCompany: PscCompany = {
      id,
      legalCompanyName: dto.legalCompanyName,
      tradingName: dto.tradingName,
      companyRegistrationNumber: dto.companyRegistrationNumber,
      nscdcLicenceNumber: dto.nscdcLicenceNumber,
      nscdcLicenceExpiryDate: dto.nscdcLicenceExpiryDate,
      nscdcVerificationStatus: 'PENDING',
      complianceDocuments: dto.complianceDocuments,
      businessEmail: dto.businessEmail.toLowerCase(),
      businessPhone: dto.businessPhone,
      country: dto.country,
      state: dto.state,
      city: dto.city,
      businessAddress: dto.businessAddress,
      companyColor: dto.companyColor || '#0F172A',
      logoUrl: dto.logoUrl,
      verificationStatus: PscVerificationStatus.PENDING_VERIFICATION,
      verificationProvider: 'QoreId',
      verificationProviderRef: cacRecord.reference,
      cacVerification: cacRecord,
      activeEstateCount: 0,
      eligibleForMultiSite: false,
      recommendedTooling: 'PER_ESTATE_SUPER_GUARD_ADMIN_TOOLS',
      isActivated: false,
      createdAt: new Date(),
    };

    this.companyMeta.set(id, {
      nscdcLicenceExpiryDate: dto.nscdcLicenceExpiryDate,
      nscdcVerificationStatus: 'PENDING',
      complianceDocuments: dto.complianceDocuments,
    });

    // Hash password outside the DB transaction so CPU-bound scrypt never holds a DB transaction open
    const precomputedPasswordHash = await this.authService.hashPasswordAsync(
      dto.adminPassword,
    );
    let createdAdminId: string;

    if (this.prisma.isDbConnected) {
      // 1. Persist company and initial admin atomically WITHOUT remote HTTP calls or scrypt inside the transaction
      const createdAdmin = await this.prisma.$transaction(async (tx) => {
        await tx.pscCompany.create({
          data: {
            id,
            legalCompanyName: newCompany.legalCompanyName,
            tradingName: newCompany.tradingName,
            companyRegistrationNumber: newCompany.companyRegistrationNumber,
            nscdcLicenceNumber: newCompany.nscdcLicenceNumber,
            businessEmail: newCompany.businessEmail,
            businessPhone: newCompany.businessPhone,
            country: newCompany.country,
            state: newCompany.state,
            city: newCompany.city,
            businessAddress: newCompany.businessAddress,
            primaryColor: newCompany.companyColor,
            logoUrl: newCompany.logoUrl,
            verificationStatus: 'PENDING_VERIFICATION',
            verificationProvider: 'QoreId',
            verificationProviderRef: cacRecord.reference,
            activeEstateCount: 0,
            eligibleForMultiSite: false,
            isActivated: false,
          },
        });

        return this.authService.createInitialAdminInTransaction(
          {
            pscId: id,
            fullName: dto.adminFullName,
            email: dto.adminEmail,
            phone: dto.adminPhone,
            jobTitle: dto.adminJobTitle,
            password: dto.adminPassword,
            passwordHash: precomputedPasswordHash,
            termsAccepted: dto.termsAccepted,
            privacyPolicyAccepted: dto.privacyPolicyAccepted,
          },
          tx,
        );
      });
      createdAdminId = createdAdmin.id;
    } else {
      const createdAdmin =
        await this.authService.createInitialAdminInTransaction({
          pscId: id,
          fullName: dto.adminFullName,
          email: dto.adminEmail,
          phone: dto.adminPhone,
          jobTitle: dto.adminJobTitle,
          password: dto.adminPassword,
          passwordHash: precomputedPasswordHash,
          termsAccepted: dto.termsAccepted,
          privacyPolicyAccepted: dto.privacyPolicyAccepted,
        });
      createdAdminId = createdAdmin.id;
      this.companies.set(id, newCompany);
    }

    // 2. Trigger DDSafe Identity Service onboarding AFTER DB transaction commits
    const { user, onboarding } =
      await this.authService.triggerOnboardingAfterCommit(
        createdAdminId,
        dto.adminEmail,
      );

    newCompany.adminUser = user as unknown as Record<string, unknown>;
    newCompany.identityOnboarding = onboarding as unknown as Record<
      string,
      unknown
    >;

    try {
      const nscdcResult = await this.verifyNscdcLicence(id);
      newCompany.nscdcVerificationStatus =
        nscdcResult.nscdcVerificationStatus;
    } catch (err) {
      this.logger.warn(
        `Automatic NSCDC licence verification failed during registration for PSC ${id}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    let syncedByVerification = false;
    try {
      const cacResult = await this.verifyCacWithQoreId(id);
      newCompany.verificationStatus = cacResult.company.verificationStatus;
      newCompany.verificationProvider = cacResult.company.verificationProvider;
      newCompany.verificationProviderRef =
        cacResult.company.verificationProviderRef;
      newCompany.cacVerification = cacResult.cacVerification;
      newCompany.eligibilityCheckedAt = cacResult.company.eligibilityCheckedAt;
      newCompany.eligibleForMultiSite = cacResult.company.eligibleForMultiSite;
      newCompany.recommendedTooling = cacResult.company.recommendedTooling;
      syncedByVerification = true;
    } catch (err) {
      this.logger.warn(
        `Automatic QoreID CAC verification failed during registration for PSC ${id}; keeping status as PENDING_VERIFICATION: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    if (!syncedByVerification) {
      await this.estateSyncService?.enqueueCompanySync(newCompany);
    }

    this.eventEmitter?.emit(NotificationEvents.PSC_REGISTERED, {
      pscId: newCompany.id,
      legalCompanyName: newCompany.legalCompanyName,
      businessEmail: newCompany.businessEmail,
      nscdcLicenceNumber: newCompany.nscdcLicenceNumber,
    });

    return newCompany;
  }

  /**
   * Verifies a PSC's CAC registration number via QoreID and updates the company's verification status.
   */
  async verifyCacWithQoreId(
    pscId: string,
    dto?: VerifyPscCacDto,
  ): Promise<{
    company: PscCompany;
    cacVerification: QoreIdCacVerificationRecord;
  }> {
    const company = await this.findById(pscId);

    if (company.verificationStatus === PscVerificationStatus.SUSPENDED) {
      throw new BadRequestException(
        'Cannot run CAC verification on a suspended PSC account',
      );
    }

    const regNumberToVerify =
      dto?.regNumber?.trim() || company.companyRegistrationNumber;
    const cacRecord = await this.qoreIdService.verifyCac({
      pscId: company.id,
      regNumber: regNumberToVerify,
      legalCompanyName: company.legalCompanyName,
      tier: dto?.tier,
      existingReference: company.verificationProviderRef,
    });

    const nextStatus =
      cacRecord.status === 'VERIFIED'
        ? PscVerificationStatus.VERIFIED
        : PscVerificationStatus.REJECTED;

    company.companyRegistrationNumber = regNumberToVerify;
    company.verificationStatus = nextStatus;
    company.verificationProvider = 'QoreId';
    company.verificationProviderRef = cacRecord.reference;
    company.cacVerification = cacRecord;
    company.eligibilityCheckedAt = new Date();
    company.eligibleForMultiSite =
      company.verificationStatus === PscVerificationStatus.VERIFIED &&
      company.activeEstateCount >= this.minQualifyingEstates;

    this.companies.set(pscId, company);
    this.companyCache.delete(pscId);

    if (this.prisma.isDbConnected) {
      await this.prisma.pscCompany.update({
        where: { id: pscId },
        data: {
          companyRegistrationNumber: regNumberToVerify,
          verificationStatus: nextStatus as
            | 'PENDING_VERIFICATION'
            | 'VERIFIED'
            | 'REJECTED'
            | 'SUSPENDED',
          verificationProvider: 'QoreId',
          verificationProviderRef: cacRecord.reference,
          eligibleForMultiSite: company.eligibleForMultiSite,
          eligibilityCheckedAt: company.eligibilityCheckedAt,
        },
      });
    }

    await this.estateSyncService?.enqueueCompanySync(company);

    return {
      company,
      cacVerification: cacRecord,
    };
  }

  /**
   * Retrieves the PSC's current CAC verification status and QoreID verification record.
   */
  async getVerificationStatus(pscId: string): Promise<{
    pscId: string;
    legalCompanyName: string;
    companyRegistrationNumber: string;
    verificationStatus: PscVerificationStatus;
    verificationProvider: string;
    verificationProviderRef?: string;
    cacVerification?: QoreIdCacVerificationRecord;
  }> {
    const company = await this.findById(pscId);
    const cacVerification =
      this.qoreIdService.getVerificationByPscId(pscId) ||
      (company.verificationProviderRef
        ? this.qoreIdService.getVerificationByReference(
            company.verificationProviderRef,
          )
        : undefined);

    return {
      pscId: company.id,
      legalCompanyName: company.legalCompanyName,
      companyRegistrationNumber: company.companyRegistrationNumber,
      verificationStatus: company.verificationStatus,
      verificationProvider: company.verificationProvider || 'QoreId',
      verificationProviderRef:
        cacVerification?.reference || company.verificationProviderRef,
      cacVerification,
    };
  }

  /**
   * Handles incoming QoreID webhook callbacks for asynchronous CAC verification updates.
   */
  async handleQoreIdWebhook(
    signature: string,
    payload: QoreIdWebhookEvent,
    rawBody?: Buffer | string,
  ): Promise<{
    received: boolean;
    pscId?: string;
    reference?: string;
    verificationStatus?: PscVerificationStatus;
  }> {
    const isValid = this.qoreIdService.verifyWebhookSignature(
      signature,
      rawBody || payload,
    );
    if (!isValid) {
      throw new BadRequestException('Invalid QoreID webhook signature');
    }

    const record = this.qoreIdService.processWebhookEvent(payload);
    if (!record) {
      return { received: true };
    }

    try {
      const company = await this.findById(record.pscId);
      if (company.verificationStatus !== PscVerificationStatus.SUSPENDED) {
        const nextStatus =
          record.status === 'VERIFIED'
            ? PscVerificationStatus.VERIFIED
            : PscVerificationStatus.REJECTED;

        company.verificationStatus = nextStatus;
        company.verificationProvider = 'QoreId';
        company.verificationProviderRef = record.reference;
        company.cacVerification = record;
        company.eligibilityCheckedAt = new Date();
        company.eligibleForMultiSite =
          company.verificationStatus === PscVerificationStatus.VERIFIED &&
          company.activeEstateCount >= this.minQualifyingEstates;

        this.companies.set(company.id, company);
        this.companyCache.delete(company.id);

        if (this.prisma.isDbConnected) {
          await this.prisma.pscCompany.update({
            where: { id: company.id },
            data: {
              verificationStatus: nextStatus as
                | 'PENDING_VERIFICATION'
                | 'VERIFIED'
                | 'REJECTED'
                | 'SUSPENDED',
              verificationProvider: 'QoreId',
              verificationProviderRef: record.reference,
              eligibleForMultiSite: company.eligibleForMultiSite,
              eligibilityCheckedAt: company.eligibilityCheckedAt,
            },
          });
        }

        await this.estateSyncService?.enqueueCompanySync(company);

        return {
          received: true,
          pscId: company.id,
          reference: record.reference,
          verificationStatus: nextStatus,
        };
      }
    } catch {
      // Ignore if company is not in local store / DB
    }

    return {
      received: true,
      pscId: record.pscId,
      reference: record.reference,
    };
  }

  async setVerificationStatus(
    pscId: string,
    status: PscVerificationStatus,
  ): Promise<PscCompany> {
    const company = await this.findById(pscId);
    company.verificationStatus = status;
    this.companies.set(pscId, company);
    this.companyCache.delete(pscId);

    if (this.prisma.isDbConnected) {
      await this.prisma.pscCompany.update({
        where: { id: pscId },
        data: {
          verificationStatus: status as
            | 'PENDING_VERIFICATION'
            | 'VERIFIED'
            | 'REJECTED'
            | 'SUSPENDED',
        },
      });
    }

    await this.estateSyncService?.enqueueCompanySync(company);

    this.eventEmitter?.emit(NotificationEvents.PSC_VERIFICATION_UPDATED, {
      pscId: company.id,
      legalCompanyName: company.legalCompanyName,
      businessEmail: company.businessEmail,
      verificationStatus: company.verificationStatus,
    });

    return company;
  }

  async updateProfile(
    pscId: string,
    dto: UpdatePscProfileDto,
  ): Promise<PscCompany> {
    const company = await this.findById(pscId);

    if (dto.legalCompanyName !== undefined) {
      company.legalCompanyName = dto.legalCompanyName;
    }
    if (dto.tradingName !== undefined) {
      company.tradingName = dto.tradingName;
    }
    if (dto.businessPhone !== undefined) {
      company.businessPhone = dto.businessPhone;
    }
    if (dto.businessAddress !== undefined) {
      company.businessAddress = dto.businessAddress;
    }
    if (dto.companyColor !== undefined) {
      company.companyColor = dto.companyColor;
    }
    if (dto.logoUrl !== undefined) {
      company.logoUrl = dto.logoUrl;
    }
    if (dto.nscdcLicenceNumber !== undefined) {
      company.nscdcLicenceNumber = dto.nscdcLicenceNumber;
    }
    if (dto.nscdcLicenceExpiryDate !== undefined) {
      company.nscdcLicenceExpiryDate = dto.nscdcLicenceExpiryDate;
    }
    if (dto.complianceDocuments !== undefined) {
      company.complianceDocuments = dto.complianceDocuments;
    }

    this.companyMeta.set(pscId, {
      nscdcLicenceExpiryDate: company.nscdcLicenceExpiryDate,
      nscdcVerificationStatus: company.nscdcVerificationStatus,
      complianceDocuments: company.complianceDocuments,
    });
    this.companies.set(pscId, company);
    this.companyCache.delete(pscId);

    if (this.prisma.isDbConnected) {
      await this.prisma.pscCompany.update({
        where: { id: pscId },
        data: {
          legalCompanyName: company.legalCompanyName,
          tradingName: company.tradingName,
          businessPhone: company.businessPhone,
          businessAddress: company.businessAddress,
          primaryColor: company.companyColor,
          logoUrl: company.logoUrl,
          nscdcLicenceNumber: company.nscdcLicenceNumber,
        },
      });
    }

    await this.estateSyncService?.enqueueCompanySync(company);
    return company;
  }

  async verifyNscdcLicence(pscId: string): Promise<{
    pscId: string;
    nscdcLicenceNumber: string;
    nscdcVerificationStatus: 'PENDING' | 'VERIFIED' | 'REJECTED';
    verifiedAt?: Date;
    reason?: string;
  }> {
    const company = await this.findById(pscId);
    const licence = (company.nscdcLicenceNumber || '').trim();

    let status: 'PENDING' | 'REJECTED' = 'PENDING';
    let reason: string | undefined =
      'NSCDC licence format and expiry validated; awaiting manual compliance review by D-Degree Admin';

    if (!licence || licence.length < 5) {
      status = 'REJECTED';
      reason = 'NSCDC licence number is missing or invalid';
    } else if (
      company.nscdcLicenceExpiryDate &&
      new Date(company.nscdcLicenceExpiryDate) <= new Date()
    ) {
      status = 'REJECTED';
      reason = `NSCDC licence expired on ${company.nscdcLicenceExpiryDate}`;
    }

    company.nscdcVerificationStatus = status;
    this.companyMeta.set(pscId, {
      nscdcLicenceExpiryDate: company.nscdcLicenceExpiryDate,
      nscdcVerificationStatus: status,
      complianceDocuments: company.complianceDocuments,
    });
    this.companies.set(pscId, company);
    this.companyCache.delete(pscId);

    return {
      pscId,
      nscdcLicenceNumber: company.nscdcLicenceNumber,
      nscdcVerificationStatus: status,
      reason,
    };
  }

  /**
   * Manually approves or rejects a PSC's NSCDC licence after compliance review.
   */
  async reviewNscdcLicence(
    pscId: string,
    status: 'VERIFIED' | 'REJECTED',
    reason?: string,
  ): Promise<{
    pscId: string;
    nscdcLicenceNumber: string;
    nscdcVerificationStatus: 'VERIFIED' | 'REJECTED';
    verifiedAt?: Date;
    reason?: string;
  }> {
    if (status !== 'VERIFIED' && status !== 'REJECTED') {
      throw new BadRequestException(
        'NSCDC review status must be either VERIFIED or REJECTED',
      );
    }

    const company = await this.findById(pscId);
    const licence = (company.nscdcLicenceNumber || '').trim();

    if (status === 'VERIFIED' && (!licence || licence.length < 5)) {
      throw new BadRequestException(
        'Cannot approve NSCDC verification without a valid licence number',
      );
    }

    company.nscdcVerificationStatus = status;
    this.companyMeta.set(pscId, {
      nscdcLicenceExpiryDate: company.nscdcLicenceExpiryDate,
      nscdcVerificationStatus: status,
      complianceDocuments: company.complianceDocuments,
    });
    this.companies.set(pscId, company);
    this.companyCache.delete(pscId);

    await this.estateSyncService?.enqueueCompanySync(company);

    return {
      pscId,
      nscdcLicenceNumber: company.nscdcLicenceNumber,
      nscdcVerificationStatus: status,
      verifiedAt: status === 'VERIFIED' ? new Date() : undefined,
      reason:
        status === 'REJECTED'
          ? reason || 'NSCDC licence rejected during manual compliance review'
          : reason,
    };
  }

  async checkEligibility(pscId: string): Promise<PscCompany> {
    const distinctEstates = new Set<string>();
    const now = new Date();

    const [company, grants, contracts] = await Promise.all([
      this.findById(pscId),
      this.grantsPort
        ? this.grantsPort.listGrantsForPsc(pscId).catch(() => [])
        : Promise.resolve([]),
      this.prisma.isDbConnected
        ? this.prisma.pscContract
            .findMany({
              where: {
                pscId,
                contractStatus: { in: ['ACTIVE', 'PENDING_AUTHORIZATION'] },
                endDate: { gt: now },
              },
              select: { estateId: true, contractStatus: true },
            })
            .catch(() => [])
        : Promise.resolve([]),
    ]);

    for (const grant of grants) {
      if (
        grant.status === GrantStatus.ACTIVE &&
        !grant.revokedAt &&
        new Date(grant.expiresAt) > now
      ) {
        distinctEstates.add(grant.estateId);
      }
    }

    for (const c of contracts) {
      if (c.contractStatus === 'ACTIVE') {
        distinctEstates.add(c.estateId);
      }
    }

    company.activeEstateCount = Math.max(
      company.activeEstateCount,
      distinctEstates.size,
    );
    company.eligibilityCheckedAt = now;
    company.eligibleForMultiSite =
      company.verificationStatus === PscVerificationStatus.VERIFIED &&
      company.activeEstateCount >= this.minQualifyingEstates;
    company.recommendedTooling = company.eligibleForMultiSite
      ? 'DEDICATED_MULTI_SITE_PRODUCT'
      : 'PER_ESTATE_SUPER_GUARD_ADMIN_TOOLS';

    this.companies.set(pscId, company);
    this.companyCache.delete(pscId);

    if (this.prisma.isDbConnected) {
      await this.prisma.pscCompany.update({
        where: { id: pscId },
        data: {
          activeEstateCount: company.activeEstateCount,
          eligibleForMultiSite: company.eligibleForMultiSite,
          eligibilityCheckedAt: company.eligibilityCheckedAt,
        },
      });
    }

    return company;
  }

  async activateProduct(
    pscId: string,
    dto: ActivateProductDto,
  ): Promise<PscCompany> {
    const company = await this.findById(pscId);

    if (!company.eligibleForMultiSite) {
      throw new BadRequestException(
        `PSC does not currently qualify for dedicated multi-site product (Threshold: ${this.minQualifyingEstates} verified estates required)`,
      );
    }

    company.isActivated = true;
    this.companies.set(pscId, company);
    this.companyCache.delete(pscId);

    if (this.prisma.isDbConnected) {
      await this.prisma.pscCompany.update({
        where: { id: pscId },
        data: {
          isActivated: true,
          activatedAt: new Date(),
          subscriptionBillingFrequency: dto.billingFrequency,
        },
      });
    }

    await this.estateSyncService?.enqueueCompanySync(company);

    this.eventEmitter?.emit(NotificationEvents.PSC_PRODUCT_ACTIVATED, {
      pscId: company.id,
      legalCompanyName: company.legalCompanyName,
      businessEmail: company.businessEmail,
      billingFrequency: dto.billingFrequency,
    });

    return company;
  }

  async findById(pscId: string): Promise<PscCompany> {
    if (this.prisma.isDbConnected) {
      return this.companyCache.getOrLoad(pscId, async () => {
        const dbCompany = await this.prisma.pscCompany.findUnique({
          where: { id: pscId },
        });
        if (!dbCompany) {
          throw new NotFoundException(`PSC with ID ${pscId} not found`);
        }
        const cacVerification = this.qoreIdService.getVerificationByPscId(pscId);
        const meta = this.companyMeta.get(pscId);
        const eligible = dbCompany.eligibleForMultiSite;
        return {
          id: dbCompany.id,
          legalCompanyName: dbCompany.legalCompanyName,
          tradingName: dbCompany.tradingName || undefined,
          companyRegistrationNumber: dbCompany.companyRegistrationNumber || '',
          nscdcLicenceNumber: dbCompany.nscdcLicenceNumber || '',
          nscdcLicenceExpiryDate: meta?.nscdcLicenceExpiryDate,
          nscdcVerificationStatus: meta?.nscdcVerificationStatus,
          complianceDocuments: meta?.complianceDocuments,
          businessEmail: dbCompany.businessEmail,
          businessPhone: dbCompany.businessPhone,
          country: dbCompany.country,
          state: dbCompany.state,
          city: dbCompany.city,
          businessAddress: dbCompany.businessAddress,
          companyColor: dbCompany.primaryColor || undefined,
          logoUrl: dbCompany.logoUrl || undefined,
          verificationStatus:
            dbCompany.verificationStatus as PscVerificationStatus,
          verificationProvider: dbCompany.verificationProvider || 'QoreId',
          verificationProviderRef:
            dbCompany.verificationProviderRef || undefined,
          cacVerification,
          activeEstateCount: dbCompany.activeEstateCount,
          eligibleForMultiSite: eligible,
          recommendedTooling: eligible
            ? 'DEDICATED_MULTI_SITE_PRODUCT'
            : 'PER_ESTATE_SUPER_GUARD_ADMIN_TOOLS',
          eligibilityCheckedAt: dbCompany.eligibilityCheckedAt || undefined,
          isActivated: dbCompany.isActivated,
          createdAt: dbCompany.createdAt,
        };
      });
    }

    const company = this.companies.get(pscId);
    if (!company) {
      throw new NotFoundException(`PSC with ID ${pscId} not found`);
    }
    const cacVerification = this.qoreIdService.getVerificationByPscId(pscId);
    if (cacVerification) {
      company.cacVerification = cacVerification;
    }
    company.recommendedTooling = company.eligibleForMultiSite
      ? 'DEDICATED_MULTI_SITE_PRODUCT'
      : 'PER_ESTATE_SUPER_GUARD_ADMIN_TOOLS';
    return company;
  }
}
