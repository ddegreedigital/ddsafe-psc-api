export type AccessResult = 'ALLOWED' | 'DENIED';

export interface AccessAuditLogEntry {
  id: string;
  pscId: string;
  estateId: string;
  grantId?: string;
  authenticatedUser: string;
  resource: string;
  action: string;
  accessResult: AccessResult;
  reason?: string;
  ipAddress?: string;
  timestamp: Date;
}
