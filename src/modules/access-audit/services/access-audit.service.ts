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
    if (this.prisma?.isDbConnected && this.logEntries.length > 500) {
      this.logEntries.splice(0, this.logEntries.length - 500);
    }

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
    const mergedMap = new Map<string, AccessAuditLogEntry>();

    if (this.prisma?.isDbConnected) {
      try {
        const dbLogs = await this.prisma.pscAccessAuditLog.findMany({
          where: {
            estateId,
            ...(accessResult ? { accessResult } : {}),
          },
          orderBy: { createdAt: 'desc' },
        });
        for (const db of dbLogs) {
          const rawResource = db.resourceRequested || '';
          const spaceIdx = rawResource.indexOf(' ');
          const action =
            spaceIdx > 0 ? rawResource.slice(0, spaceIdx) : 'ACCESS';
          const resource =
            spaceIdx > 0 ? rawResource.slice(spaceIdx + 1) : rawResource;

          mergedMap.set(db.id, {
            id: db.id,
            pscId: db.pscId,
            estateId: db.estateId,
            grantId: db.grantId || undefined,
            authenticatedUser: db.performedBy || 'unknown',
            resource,
            action,
            accessResult: db.accessResult as AccessResult,
            reason: db.denialReason || undefined,
            timestamp: db.createdAt,
          });
        }
      } catch {
        // Fallback to in-memory entries
      }
    }

    for (const entry of this.logEntries) {
      if (entry.estateId !== estateId) continue;
      if (accessResult && entry.accessResult !== accessResult) continue;
      if (!mergedMap.has(entry.id)) {
        mergedMap.set(entry.id, entry);
      }
    }

    return Array.from(mergedMap.values()).sort(
      (a, b) =>
        new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
    );
  }

  async listAuditLogsForPsc(
    pscId: string,
    filters: {
      estateId?: string;
      accessResult?: AccessResult;
      resourceRequested?: string;
      performedBy?: string;
      from?: string;
      to?: string;
      page?: number;
      limit?: number;
    } = {},
  ) {
    const page = filters.page || 1;
    const limit = filters.limit || 25;

    if (this.prisma?.isDbConnected) {
      try {
        const where: Record<string, any> = { pscId };
        if (filters.estateId) where.estateId = filters.estateId;
        if (filters.accessResult) where.accessResult = filters.accessResult;
        if (filters.resourceRequested) {
          where.resourceRequested = {
            contains: filters.resourceRequested,
            mode: 'insensitive',
          };
        }
        if (filters.performedBy) {
          where.performedBy = {
            contains: filters.performedBy,
            mode: 'insensitive',
          };
        }
        if (filters.from || filters.to) {
          where.createdAt = {
            ...(filters.from ? { gte: new Date(filters.from) } : {}),
            ...(filters.to ? { lte: new Date(filters.to) } : {}),
          };
        }

        const [dbLogs, total] = await Promise.all([
          this.prisma.pscAccessAuditLog.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip: (page - 1) * limit,
            take: limit,
          }),
          this.prisma.pscAccessAuditLog.count({ where }),
        ]);

        const items: AccessAuditLogEntry[] = dbLogs.map((db) => {
          const rawResource = db.resourceRequested || '';
          const spaceIdx = rawResource.indexOf(' ');
          const action =
            spaceIdx > 0 ? rawResource.slice(0, spaceIdx) : 'ACCESS';
          const resource =
            spaceIdx > 0 ? rawResource.slice(spaceIdx + 1) : rawResource;

          return {
            id: db.id,
            pscId: db.pscId,
            estateId: db.estateId,
            grantId: db.grantId || undefined,
            authenticatedUser: db.performedBy || 'unknown',
            resource,
            action,
            accessResult: db.accessResult as AccessResult,
            reason: db.denialReason || undefined,
            timestamp: db.createdAt,
          };
        });

        return {
          items,
          meta: { total, page, limit },
        };
      } catch {
        // Fallback to in-memory
      }
    }

    const mergedMap = new Map<string, AccessAuditLogEntry>();
    for (const entry of this.logEntries) {
      if (entry.pscId !== pscId) continue;
      if (filters.estateId && entry.estateId !== filters.estateId) continue;
      if (filters.accessResult && entry.accessResult !== filters.accessResult)
        continue;
      if (!mergedMap.has(entry.id)) {
        mergedMap.set(entry.id, entry);
      }
    }

    let items = Array.from(mergedMap.values());
    if (filters.resourceRequested) {
      const q = filters.resourceRequested.toLowerCase();
      items = items.filter(
        (i) =>
          i.resource.toLowerCase().includes(q) ||
          i.action.toLowerCase().includes(q),
      );
    }
    if (filters.performedBy) {
      const p = filters.performedBy.toLowerCase();
      items = items.filter((i) =>
        i.authenticatedUser.toLowerCase().includes(p),
      );
    }
    if (filters.from) {
      const fromDate = new Date(filters.from);
      items = items.filter((i) => new Date(i.timestamp) >= fromDate);
    }
    if (filters.to) {
      const toDate = new Date(filters.to);
      items = items.filter((i) => new Date(i.timestamp) <= toDate);
    }

    items.sort(
      (a, b) =>
        new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
    );

    const total = items.length;
    const paginated = items.slice((page - 1) * limit, page * limit);

    return {
      items: paginated,
      meta: { total, page, limit },
    };
  }
}
