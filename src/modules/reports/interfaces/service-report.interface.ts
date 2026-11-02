export interface ServiceReportMetrics {
  totalScheduledShifts: number;
  completedShifts: number;
  noShowShifts: number;
  lateArrivalShifts: number;
  attendanceSlaPercent: number;
  totalPatrolCheckpointsExpected: number;
  totalPatrolCheckpointsScanned: number;
  patrolComplianceSlaPercent: number;
  totalIncidentsReported: number;
  totalSosTriggered: number;
  averageIncidentResponseTimeMinutes: number;
  totalAuditsConducted: number;
  correctiveActionsResolved: number;
  overallSlaMet: boolean;
}

export interface ClientServiceReport {
  id: string;
  pscId: string;
  estateId: string;
  estateName: string;
  contractReference: string;
  reportingPeriod: string; // e.g. "October 2026"
  startDate: Date;
  endDate: Date;
  metrics: ServiceReportMetrics;
  executiveSummary: string;
  isPublishedToClient: boolean;
  publishedAt?: Date;
  publishedBy?: string;
  createdAt: Date;
  updatedAt: Date;
}
