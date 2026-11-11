export type QoreIdVerificationTier = 'basic' | 'premium';
export type QoreIdCacRecordStatus = 'PENDING' | 'VERIFIED' | 'REJECTED' | 'FAILED';

export interface QoreIdAffiliate {
  name: string;
  type: string;
  address?: string;
  email?: string;
  phone?: string;
}

export interface QoreIdCacCompanyDetails {
  rcNumber: string;
  companyName: string;
  companyType?: string;
  registrationDate?: string;
  status?: string;
  headOfficeAddress?: string;
  branchAddress?: string;
  companyEmail?: string;
  city?: string;
  lga?: string;
  state?: string;
  classification?: string;
  shareCapital?: string;
  affiliates?: QoreIdAffiliate[];
}

export interface QoreIdCacVerificationParams {
  pscId: string;
  regNumber: string;
  legalCompanyName: string;
  tier?: QoreIdVerificationTier;
  existingReference?: string;
}

export interface QoreIdCacVerificationRecord {
  id: string;
  provider: 'QoreId';
  reference: string;
  pscId: string;
  regNumber: string;
  normalizedRegNumber: string;
  requestedCompanyName: string;
  tier: QoreIdVerificationTier;
  status: QoreIdCacRecordStatus;
  cacCheck: 'verified' | 'unverified' | 'pending' | 'failed';
  nameMatch: boolean;
  companyStatusActive: boolean;
  cacDetails?: QoreIdCacCompanyDetails;
  rejectionReason?: string;
  verifiedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface QoreIdWebhookEvent {
  event?: string;
  id?: number | string;
  reference?: string;
  status?: {
    state?: string;
    status?: string;
  };
  summary?: {
    cac_check?: string;
  };
  cac?: {
    rcNumber?: string;
    companyName?: string;
    companyType?: string;
    registrationDate?: string;
    branchAddress?: string;
    companyEmail?: string;
    city?: string;
    classification?: string;
    headOfficeAddress?: string;
    lga?: string;
    state?: string;
    status?: string;
    shareCapital?: string;
    affiliates?: QoreIdAffiliate[];
    [key: string]: unknown;
  };
  metadata?: {
    pscId?: string;
    reference?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

