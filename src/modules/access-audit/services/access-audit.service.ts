import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { AccessAuditLogEntry, AccessResult } from '../interfaces/access-audit.interface';

@Injectable()
export class AccessAuditService {
  private logEntries: AccessAuditLogEntry[] = [];

  constructor(@Optional() private readonly prisma?: PrismaService) {
    // Seed initial audit log entries for OderaSafe Estate
    this.recordAccess({
      pscId: 'psc-secureforce-001',
      estateId: 'estate-oderasafe',
      grantId: 'grant-oderasafe-001',
      authenticatedUser: 'supreme.guard@secureforce.ng',
      resource: '/api/v1/operations/cross-estate',
      action: 'GET',
      accessResult: 'ALLOWED',
      ipAddress: '197.210.84.12',
    });

    this.recordAccess({
      pscId: 'psc-secureforce-001',
      estateId: 'estate-oderasafe',
      grantId: 'grant-oderasafe-001',
      authenticatedUser: 'guard.001@secureforce.ng',
      resource: '/api/v1/wallet/resident-balance',
      action: 'GET',
      accessResult: 'DENIED',
      reason: 'Prohibited resource: PSC access is strictly blocked from resident financial records',
      ipAddress: '197.210.84.14',
    });
  }

  recordAccess(entry: Omit<AccessAuditLogEntry, 'id' | 'timestamp'>): AccessAuditLogEntry {
    const fullEntry: AccessAuditLogEntry = {
      ...entry,
      id: `audit-log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: new Date(),
    };
    this.logEntries.push(fullEntry);

    if (this.prisma?.isDbConnected) {
      try {
        this.prisma.pscAccessAuditLog.create({
          data: {
            id: fullEntry.id,
            pscId: fullEntry.pscId,
            estateId: fullEntry.estateId,
            grantId: fullEntry.grantId,
            resourceRequested: `${fullEntry.action} ${fullEntry.resource}`,
            accessResult: fullEntry.accessResult,
            denialReason: fullEntry.reason,
            performedBy: fullEntry.authenticatedUser,
          },
        }).catch(() => {});
      } catch {
        // Fallback
      }
    }

    return fullEntry;
  }

  async listAuditLogsForEstate(
    estateId: string,
    accessResult?: AccessResult,
  ): Promise<AccessAuditLogEntry[]> {
    let list = this.logEntries.filter((l) => l.estateId === estateId);
    if (accessResult) {
      list = list.filter((l) => l.accessResult === accessResult);
    }
    return list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }
}
