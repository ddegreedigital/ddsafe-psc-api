import { Injectable, NotFoundException } from '@nestjs/common';
import * as crypto from 'crypto';
import { TtlCache } from '../../../common/cache/ttl-cache';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { EstateGrant, IGrantsPort } from '../interfaces/grants-port.interface';
import {
  fromEstateScope,
  GrantScope,
  toEstateScope,
} from '../../../common/enums/scope.enum';
import { GrantStatus } from '../../../common/enums/status.enum';

@Injectable()
export class PrismaGrantsService implements IGrantsPort {
  // Local fallback store for offline tests
  private localGrants: Map<string, EstateGrant> = new Map();
  private readonly grantsByPscCache = new TtlCache<string, EstateGrant[]>(
    500,
    15_000,
  );
  private readonly grantsCacheTtlMs: number;

  constructor(private readonly prisma: PrismaService) {
    const rawTtl = Number(process.env.GRANTS_CACHE_TTL_MS ?? '15000');
    this.grantsCacheTtlMs =
      Number.isFinite(rawTtl) && rawTtl >= 0 ? rawTtl : 15_000;
    const defaultGrant: EstateGrant = {
      id: 'grant-oderasafe-001',
      pscId: 'psc-secureforce-001',
      estateId: 'estate-oderasafe',
      contractId: 'contract-oderasafe-001',
      scopes: [
        GrantScope.GUARDS,
        GrantScope.PATROL,
        GrantScope.INCIDENTS,
        GrantScope.SOS_LOCATION,
      ],
      status: GrantStatus.ACTIVE,
      expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
      approvedBy: 'admin@oderasafe.com',
      createdAt: new Date(),
    };
    this.localGrants.set(defaultGrant.id, defaultGrant);
  }

  async findActiveGrant(pscId: string, estateId: string): Promise<EstateGrant | null> {
    const grants = await this.listGrantsForPsc(pscId);
    const now = new Date();

    return (
      grants.find(
        (grant) =>
          grant.pscId === pscId &&
          grant.estateId === estateId &&
          grant.status === GrantStatus.ACTIVE &&
          !grant.revokedAt &&
          new Date(grant.expiresAt) > now,
      ) || null
    );
  }

  async findGrantByEstate(estateId: string, pscId?: string): Promise<EstateGrant | null> {
    if (pscId) {
      const grants = await this.listGrantsForPsc(pscId);
      const matching = grants
        .filter((g) => g.estateId === estateId)
        .sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        );
      return matching[0] || null;
    }

    if (this.prisma.isDbConnected) {
      try {
        const grant = await this.prisma.pscEstateGrant.findFirst({
          where: { estateId },
          orderBy: { createdAt: 'desc' },
        });
        return grant ? this.mapToDomain(grant) : null;
      } catch {
        // Fallback to local
      }
    }

    const estateGrants = Array.from(this.localGrants.values())
      .filter((g) => g.estateId === estateId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return estateGrants[0] || null;
  }

  async listGrantsForPsc(pscId: string): Promise<EstateGrant[]> {
    if (this.prisma.isDbConnected) {
      const loadFromDb = async () => {
        try {
          const grants = await this.prisma.pscEstateGrant.findMany({
            where: { pscId },
            orderBy: { createdAt: 'desc' },
          });
          return grants.map((g) => this.mapToDomain(g));
        } catch {
          return Array.from(this.localGrants.values()).filter(
            (g) => g.pscId === pscId,
          );
        }
      };

      if (this.grantsCacheTtlMs <= 0) {
        return loadFromDb();
      }
      return this.grantsByPscCache.getOrLoad(
        pscId,
        loadFromDb,
        this.grantsCacheTtlMs,
      );
    }

    return Array.from(this.localGrants.values()).filter((g) => g.pscId === pscId);
  }

  async createGrant(
    grantData: Omit<EstateGrant, 'id' | 'createdAt' | 'status'>,
  ): Promise<EstateGrant> {
    const id = `grant-${crypto.randomUUID()}`;
    const normalizedScopes = grantData.scopes.map((s) => fromEstateScope(s));
    const newGrant: EstateGrant = {
      ...grantData,
      scopes: normalizedScopes,
      id,
      status: GrantStatus.ACTIVE,
      createdAt: new Date(),
    };
    this.localGrants.set(id, newGrant);
    this.grantsByPscCache.delete(grantData.pscId);

    if (this.prisma.isDbConnected) {
      try {
        const created = await this.prisma.pscEstateGrant.create({
          data: {
            id,
            pscId: grantData.pscId,
            estateId: grantData.estateId,
            contractId: grantData.contractId,
            scopes: grantData.scopes.map((s) => toEstateScope(s)) as any,
            expiresAt: grantData.expiresAt,
            approvedBy: grantData.approvedBy,
            status: 'ACTIVE',
          },
        });
        return this.mapToDomain(created);
      } catch {
        // Fallback returns newGrant
      }
    }

    return newGrant;
  }

  async revokeGrant(grantId: string, revokedBy: string, reason?: string): Promise<EstateGrant> {
    const local = this.localGrants.get(grantId);
    if (local) {
      local.status = GrantStatus.REVOKED;
      local.revokedAt = new Date();
      this.localGrants.set(grantId, local);
      this.grantsByPscCache.delete(local.pscId);
    }

    if (this.prisma.isDbConnected) {
      try {
        const updated = await this.prisma.pscEstateGrant.update({
          where: { id: grantId },
          data: {
            status: 'REVOKED',
            revokedAt: new Date(),
            revokedBy,
            revocationReason: reason,
          },
        });
        const mapped = this.mapToDomain(updated);
        this.grantsByPscCache.delete(mapped.pscId);
        return mapped;
      } catch {
        this.grantsByPscCache.clear();
      }
    }

    if (!local) {
      throw new NotFoundException(`Grant with ID ${grantId} not found`);
    }
    return local;
  }

  async extendGrant(grantId: string, newExpiresAt: Date): Promise<EstateGrant> {
    const local = this.localGrants.get(grantId);
    if (local) {
      local.expiresAt = newExpiresAt;
      this.localGrants.set(grantId, local);
      this.grantsByPscCache.delete(local.pscId);
    }

    if (this.prisma.isDbConnected) {
      try {
        const updated = await this.prisma.pscEstateGrant.update({
          where: { id: grantId },
          data: { expiresAt: newExpiresAt },
        });
        const mapped = this.mapToDomain(updated);
        this.grantsByPscCache.delete(mapped.pscId);
        return mapped;
      } catch {
        this.grantsByPscCache.clear();
      }
    }

    if (!local) {
      throw new NotFoundException(`Grant with ID ${grantId} not found`);
    }
    return local;
  }

  private mapToDomain(record: any): EstateGrant {
    return {
      id: record.id,
      pscId: record.pscId,
      estateId: record.estateId,
      contractId: record.contractId,
      scopes: Array.isArray(record.scopes)
        ? record.scopes.map((s: string) => fromEstateScope(s))
        : [],
      status: record.status as GrantStatus,
      expiresAt: record.expiresAt,
      approvedBy: record.approvedBy,
      createdAt: record.createdAt,
      revokedAt: record.revokedAt,
    };
  }
}

