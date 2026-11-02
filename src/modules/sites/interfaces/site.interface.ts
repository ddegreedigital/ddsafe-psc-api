export interface SecurityPost {
  id: string;
  postName: string;
  locationDescription: string;
  requiredGuardsPerShift: number;
  shiftPatterns: string[];
}

export interface PatrolCheckpoint {
  id: string;
  name: string;
  qrOrNfcCode: string;
  locationDescription: string;
  gpsCoordinates?: { latitude: number; longitude: number };
}

export interface PatrolRequirement {
  frequencyHours: number;
  mandatoryCheckpoints: PatrolCheckpoint[];
  notes?: string;
}

export interface IncidentEscalationProtocol {
  primaryContactName: string;
  primaryContactPhone: string;
  notifyEstateAdminImmediately: boolean;
  notes?: string;
}

export type SiteStatus = 'AWAITING_AUTHORIZATION' | 'READY_FOR_DEPLOYMENT' | 'ACTIVE';

export interface SiteProfile {
  id: string;
  pscId: string;
  estateId: string;
  contractId: string;
  siteName: string;
  address: string;
  securityPosts: SecurityPost[];
  patrolRequirements: PatrolRequirement;
  incidentEscalation: IncidentEscalationProtocol;
  siteStatus: SiteStatus;
  createdAt: Date;
  updatedAt: Date;
}
