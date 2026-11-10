import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { AuthService } from '../../auth/services/auth.service';
import { RegisterPscDto, ActivateProductDto } from '../dto/register-psc.dto';
import { PscVerificationStatus } from '../../../common/enums/status.enum';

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

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
  ) {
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

    return newCompany;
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
    return company;
  }
}
