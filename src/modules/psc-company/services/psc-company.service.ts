import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { AuthService } from '../../auth/services/auth.service';
import { RegisterPscDto, ActivateProductDto } from '../dto/register-psc.dto';
import { VerifyPscCacDto } from '../dto/qoreid.dto';
import {
  QoreIdCacVerificationRecord,
  QoreIdWebhookEvent,
} from '../interfaces/qoreid.interface';
import { QoreIdService } from './qoreid.service';
import { PscVerificationStatus } from '../../../common/enums/status.enum';
import { EstateSyncService } from '../../psc-integration/services/estate-sync.service';

export interface PscCompany {
  id: string;
  legalCompanyName: string;
  tradingName?: string;
  companyRegistrationNumber: string;
  nscdcLicenceNumber: string;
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
  eligibilityCheckedAt?: Date;
  isActivated: boolean;
  createdAt: Date;
  adminUser?: Record<string, unknown>;
  identityOnboarding?: Record<string, unknown>;
}

@Injectable()
export class PscCompanyService {
  private companies: Map<string, PscCompany> = new Map();
  private readonly minQualifyingEstates: number;
  private readonly qoreIdService: QoreIdService;

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    @Optional() qoreIdService?: QoreIdService,
    @Optional() private readonly estateSyncService?: EstateSyncService,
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
      isActivated: false,
      createdAt: new Date(),
    };

    // Hash password outside the DB transaction so CPU-bound scrypt never holds a DB transaction open
    const precomputedPasswordHash = this.authService.hashPassword(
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

    await this.estateSyncService?.enqueueCompanySync(newCompany);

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

    return company;
  }

  async checkEligibility(pscId: string): Promise<PscCompany> {
    const company = await this.findById(pscId);

    company.eligibilityCheckedAt = new Date();
    company.eligibleForMultiSite =
      company.verificationStatus === PscVerificationStatus.VERIFIED &&
      company.activeEstateCount >= this.minQualifyingEstates;

    this.companies.set(pscId, company);

    if (this.prisma.isDbConnected) {
      await this.prisma.pscCompany.update({
        where: { id: pscId },
        data: {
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

    return company;
  }

  async findById(pscId: string): Promise<PscCompany> {
    if (this.prisma.isDbConnected) {
      const dbCompany = await this.prisma.pscCompany.findUnique({
        where: { id: pscId },
      });
      if (!dbCompany) {
        throw new NotFoundException(`PSC with ID ${pscId} not found`);
      }
      const cacVerification = this.qoreIdService.getVerificationByPscId(pscId);
      return {
        id: dbCompany.id,
        legalCompanyName: dbCompany.legalCompanyName,
        tradingName: dbCompany.tradingName || undefined,
        companyRegistrationNumber: dbCompany.companyRegistrationNumber || '',
        nscdcLicenceNumber: dbCompany.nscdcLicenceNumber || '',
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
        verificationProviderRef: dbCompany.verificationProviderRef || undefined,
        cacVerification,
        activeEstateCount: dbCompany.activeEstateCount,
        eligibleForMultiSite: dbCompany.eligibleForMultiSite,
        eligibilityCheckedAt: dbCompany.eligibilityCheckedAt || undefined,
        isActivated: dbCompany.isActivated,
        createdAt: dbCompany.createdAt,
      };
    }

    const company = this.companies.get(pscId);
    if (!company) {
      throw new NotFoundException(`PSC with ID ${pscId} not found`);
    }
    const cacVerification = this.qoreIdService.getVerificationByPscId(pscId);
    if (cacVerification) {
      company.cacVerification = cacVerification;
    }
    return company;
  }
}
