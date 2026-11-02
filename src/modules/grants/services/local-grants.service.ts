import { Injectable, NotFoundException } from '@nestjs/common';
import { EstateGrant, IGrantsPort } from '../interfaces/grants-port.interface';
import { GrantStatus } from '../../../common/enums/status.enum';
import { GrantScope } from '../../../common/enums/scope.enum';

@Injectable()
export class LocalGrantsService implements IGrantsPort {
  // In-memory store for local testing/bootstrapping
  private grants: Map<string, EstateGrant> = new Map();

  constructor() {
    // Seed initial mock grant for testing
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
      expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000), // 1 year out
      approvedBy: 'admin@oderasafe.com',
      createdAt: new Date(),
    };
    this.grants.set(defaultGrant.id, defaultGrant);
  }

  async findActiveGrant(pscId: string, estateId: string): Promise<EstateGrant | null> {
    const now = new Date();
    for (const grant of this.grants.values()) {
      if (
        grant.pscId === pscId &&
        grant.estateId === estateId &&
        grant.status === GrantStatus.ACTIVE &&
        new Date(grant.expiresAt) > now
      ) {
        return grant;
      }
    }
    return null;
  }

  async findGrantByEstate(estateId: string): Promise<EstateGrant | null> {
    const estateGrants = Array.from(this.grants.values())
      .filter((g) => g.estateId === estateId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return estateGrants[0] || null;
  }

  async listGrantsForPsc(pscId: string): Promise<EstateGrant[]> {
    return Array.from(this.grants.values()).filter((g) => g.pscId === pscId);
  }

  async createGrant(
    grantData: Omit<EstateGrant, 'id' | 'createdAt' | 'status'>,
  ): Promise<EstateGrant> {
    const id = `grant-${Date.now()}`;
    const newGrant: EstateGrant = {
      ...grantData,
      id,
      status: GrantStatus.ACTIVE,
      createdAt: new Date(),
    };
    this.grants.set(id, newGrant);
    return newGrant;
  }

  async revokeGrant(grantId: string, revokedBy: string, reason?: string): Promise<EstateGrant> {
    const grant = this.grants.get(grantId);
    if (!grant) {
      throw new NotFoundException(`Grant with ID ${grantId} not found`);
    }
    grant.status = GrantStatus.REVOKED;
    grant.revokedAt = new Date();
    this.grants.set(grantId, grant);
    return grant;
  }

  async extendGrant(grantId: string, newExpiresAt: Date): Promise<EstateGrant> {
    const grant = this.grants.get(grantId);
    if (!grant) {
      throw new NotFoundException(`Grant with ID ${grantId} not found`);
    }
    grant.expiresAt = newExpiresAt;
    this.grants.set(grantId, grant);
    return grant;
  }
}
