import { EstateGrantScope } from '../../../common/enums/scope.enum';

export interface EstateCompanySyncPayload {
  pscId: string;
  legalCompanyName: string;
  tradingName?: string;
  companyRegistrationNumber: string;
  nscdcLicenceNumber: string;
  businessEmail: string;
  businessPhone: string;
  verificationStatus: string;
  eligibleForMultiSite: boolean;
  isActivated: boolean;
  isActive: boolean;
  updatedAt: string;
}

export interface EstateMemberSyncPayload {
  pscId: string;
  memberId: string;
  identityId?: string;
  email: string;
  fullName: string;
  phone: string;
  jobTitle: string;
  role: string;
  isSupremeGuard: boolean;
  isActive: boolean;
  updatedAt: string;
}

export interface EstateSiteDetailsPayload {
  siteId: string;
  pscId: string;
  estateId: string;
  contractId: string;
  siteName: string;
  address: string;
  securityPosts: Array<Record<string, unknown>>;
  dispatchInstructions?: Record<string, unknown>;
  siteStatus: string;
  updatedAt: string;
}

export type OutboxJobType =
  | 'COMPANY_SYNC'
  | 'MEMBER_SYNC'
  | 'SITE_DETAILS_SYNC';

export type OutboxJobStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'DELIVERED'
  | 'FAILED'
  | 'LOCAL_SIMULATED';

export interface IntegrationOutboxJob {
  id: string;
  type: OutboxJobType;
  aggregateId: string;
  pscId: string;
  idempotencyKey: string;
  endpoint: string;
  payload:
    | EstateCompanySyncPayload
    | EstateMemberSyncPayload
    | EstateSiteDetailsPayload;
  status: OutboxJobStatus;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: Date;
  lastError?: string;
  deliveredAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type EstateAccessRequestStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'REVOKED';

export interface EstateAccessRequestRecord {
  id: string;
  pscId: string;
  estateId: string;
  contractId?: string;
  requestedScopes: EstateGrantScope[];
  note?: string;
  requestedByUserId: string;
  requestedByEmail: string;
  status: EstateAccessRequestStatus;
  createdAt: Date;
  updatedAt: Date;
}

export type PscSosInboxStatus =
  | 'PENDING'
  | 'ACKNOWLEDGED'
  | 'DISPATCHED'
  | 'RESOLVED';

export interface PscSosInboxActionRecord {
  id: string;
  action: 'BACKUP_REQUESTED' | 'ACKNOWLEDGED' | 'DISPATCHED';
  performedByUserId: string;
  performedByEmail: string;
  note?: string;
  backupGuardId?: string;
  backupGuardName?: string;
  timestamp: Date;
}

export interface PscSosInboxLocation {
  zone?: string;
  locationDescription?: string;
  latitude?: number;
  longitude?: number;
  siteAddress?: string;
  dispatchInstructions?: Record<string, unknown>;
}

export interface PscSosRelatedIncident {
  id: string;
  title: string;
  description?: string;
  severity: string;
  status: string;
  createdAt: Date | string;
}

export interface PscSosInboxItem {
  id: string;
  incidentId: string;
  sosId: string;
  pscId: string;
  estateId: string;
  estateName?: string;
  grantId: string;
  guardId: string;
  guardName?: string;
  category?: string;
  status: PscSosInboxStatus;
  requestType: 'IMMEDIATE' | 'LATER';
  requestedAt: Date;
  acknowledgedAt?: Date;
  acknowledgedBy?: string;
  dispatchedAt?: Date;
  dispatchedBy?: string;
  dispatchNote?: string;
  backupGuardId?: string;
  backupGuardName?: string;
  location?: PscSosInboxLocation;
  relatedIncident?: PscSosRelatedIncident;
  actionHistory: PscSosInboxActionRecord[];
}
