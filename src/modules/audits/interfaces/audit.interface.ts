export type AuditOutcome = 'COMPLIANT' | 'ACTION_REQUIRED' | 'NON_COMPLIANT';
export type ActionItemStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';

export interface CorrectiveActionItem {
  id: string;
  description: string;
  assignedToName: string;
  deadline: Date;
  status: ActionItemStatus;
  resolutionNotes?: string;
  resolvedAt?: Date;
}

export interface SiteAudit {
  id: string;
  pscId: string;
  estateId: string;
  siteId: string;
  auditPeriod: string; // e.g. "2026-October"
  auditorName: string;
  attendanceScorePercent: number;
  patrolComplianceScorePercent: number;
  findings: string;
  evidencePhotoUrls: string[];
  correctiveActions: CorrectiveActionItem[];
  outcome: AuditOutcome;
  createdAt: Date;
  updatedAt: Date;
}
