import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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
}

@Injectable()
export class PscCompanyService {
  private companies: Map<string, PscCompany> = new Map();
  private readonly minQualifyingEstates: number;

  constructor(private readonly configService: ConfigService) {
    this.minQualifyingEstates = Number(
      this.configService.get<number>('MIN_QUALIFYING_ESTATES', 3),
    );

    // Seed sample company for instant FE integration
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
    // 1. Check for duplicates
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

    // 2. Validate legal acceptance
    if (!dto.termsAccepted || !dto.privacyPolicyAccepted) {
      throw new BadRequestException(
        'Terms of Service and Privacy Policy must be accepted',
      );
    }

    const id = `psc-${Date.now()}`;
    const newCompany: PscCompany = {
      id,
      legalCompanyName: dto.legalCompanyName,
      tradingName: dto.tradingName,
      companyRegistrationNumber: dto.companyRegistrationNumber,
      nscdcLicenceNumber: dto.nscdcLicenceNumber,
      businessEmail: dto.businessEmail,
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

    this.companies.set(id, newCompany);
    return newCompany;
  }

  async checkEligibility(pscId: string): Promise<PscCompany> {
    const company = this.companies.get(pscId);
    if (!company) {
      throw new NotFoundException(`PSC with ID ${pscId} not found`);
    }

    // Step 2 Core rule: Verified estates count check
    company.eligibilityCheckedAt = new Date();
    company.eligibleForMultiSite =
      company.verificationStatus === PscVerificationStatus.VERIFIED &&
      company.activeEstateCount >= this.minQualifyingEstates;

    this.companies.set(pscId, company);
    return company;
  }

  async activateProduct(pscId: string, dto: ActivateProductDto): Promise<PscCompany> {
    const company = this.companies.get(pscId);
    if (!company) {
      throw new NotFoundException(`PSC with ID ${pscId} not found`);
    }

    if (!company.eligibleForMultiSite) {
      throw new BadRequestException(
        `PSC does not currently qualify for dedicated multi-site product (Threshold: ${this.minQualifyingEstates} verified estates required)`,
      );
    }

    company.isActivated = true;
    this.companies.set(pscId, company);
    return company;
  }

  async findById(pscId: string): Promise<PscCompany> {
    const company = this.companies.get(pscId);
    if (!company) {
      throw new NotFoundException(`PSC with ID ${pscId} not found`);
    }
    return company;
  }
}
