import { IncidentStatus } from '../../../common/enums/status.enum';

export type IncidentSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface IncidentActionLog {
  id: string;
  action: string;
  performedBy: string;
  notes?: string;
  timestamp: Date;
}

export interface Incident {
  id: string;
  pscId: string;
  estateId: string;
  siteId?: string;
  isSos: boolean;
  title: string;
  description: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  locationDescription: string;
  gpsCoordinates?: { latitude: number; longitude: number };
  evidencePhotos: string[];
  reportedByGuardId?: string;
  reportedByGuardName?: string;
  dispatchedBackupGuardId?: string;
  dispatchedBackupGuardName?: string;
  actionHistory: IncidentActionLog[];
  resolvedAt?: Date;
  resolutionNotes?: string;
  createdAt: Date;
  updatedAt: Date;
}
