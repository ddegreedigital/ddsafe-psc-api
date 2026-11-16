import { Injectable, NotFoundException } from '@nestjs/common';
import * as crypto from 'crypto';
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

  constructor(private readonly prisma: PrismaService) {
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
    if (this.prisma.isDbConnected) {
      try {
        const grant = await this.prisma.pscEstateGrant.findFirst({
          where: {
            pscId,
            estateId,
            status: 'ACTIVE',
            expiresAt: { gt: new Date() },
          },
          orderBy: { createdAt: 'desc' },
        });
        return grant ? this.mapToDomain(grant) : null;
      } catch {
        // Fallback to local
      }
    }

    const now = new Date();
    const activeGrants = Array.from(this.localGrants.values())
      .filter(
        (grant) =>
          grant.pscId === pscId &&
          grant.estateId === estateId &&
          grant.status === GrantStatus.ACTIVE &&
          new Date(grant.expiresAt) > now,
      )
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
    return activeGrants[0] || null;
  }

  async findGrantByEstate(estateId: string, pscId?: string): Promise<EstateGrant | null> {
    if (this.prisma.isDbConnected) {
      try {
        const grant = await this.prisma.pscEstateGrant.findFirst({
          where: {
            estateId,
            ...(pscId ? { pscId } : {}),
          },
          orderBy: { createdAt: 'desc' },
        });
        return grant ? this.mapToDomain(grant) : null;
      } catch {
        // Fallback to local
      }
    }

    const estateGrants = Array.from(this.localGrants.values())
      .filter((g) => g.estateId === estateId && (!pscId || g.pscId === pscId))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return estateGrants[0] || null;
  }

  async listGrantsForPsc(pscId: string): Promise<EstateGrant[]> {
    if (this.prisma.isDbConnected) {
      try {
        const grants = await this.prisma.pscEstateGrant.findMany({
          where: { pscId },
          orderBy: { createdAt: 'desc' },
        });
        return grants.map((g) => this.mapToDomain(g));
      } catch {
        // Fallback to local
      }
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
        return this.mapToDomain(updated);
      } catch {
        // Fallback returns local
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
    }

    if (this.prisma.isDbConnected) {
      try {
        const updated = await this.prisma.pscEstateGrant.update({
          where: { id: grantId },
          data: { expiresAt: newExpiresAt },
        });
        return this.mapToDomain(updated);
      } catch {
        // Fallback returns local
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

