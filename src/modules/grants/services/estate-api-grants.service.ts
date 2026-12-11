import {
  ForbiddenException,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { fromEstateScope } from '../../../common/enums/scope.enum';
import { GrantStatus } from '../../../common/enums/status.enum';
import { EstateApiClientService } from '../../psc-integration/services/estate-api-client.service';
import { EstateGrant, IGrantsPort } from '../interfaces/grants-port.interface';
import { PrismaGrantsService } from './prisma-grants.service';

interface CachedGrantList {
  grants: EstateGrant[];
  fetchedAt: number;
}

@Injectable()
export class EstateApiGrantsAdapter implements IGrantsPort {
  private readonly logger = new Logger(EstateApiGrantsAdapter.name);
  private readonly cache = new Map<string, CachedGrantList>();
  private readonly inFlightByPsc = new Map<string, Promise<EstateGrant[]>>();
  private readonly cacheTtlMs = 30_000;
  private readonly isProduction: boolean;

  constructor(
    private readonly estateApiClient: EstateApiClientService,
    private readonly prismaGrantsService: PrismaGrantsService,
    @Optional() private readonly configService?: ConfigService,
  ) {
    this.isProduction =
      this.configService?.get<string>('NODE_ENV', 'development') ===
      'production';
  }

  async findActiveGrant(
    pscId: string,
    estateId: string,
  ): Promise<EstateGrant | null> {
    const grants = await this.listGrantsForPsc(pscId);
    const now = new Date();

    const active = grants.find(
      (grant) =>
        grant.pscId === pscId &&
        grant.estateId === estateId &&
        grant.status === GrantStatus.ACTIVE &&
        !grant.revokedAt &&
        new Date(grant.expiresAt) > now,
    );

    return active ?? null;
  }

  async findGrantByEstate(
    estateId: string,
    pscId?: string,
  ): Promise<EstateGrant | null> {
    if (pscId && this.estateApiClient.isRemoteSyncEnabled) {
      const grants = await this.listGrantsForPsc(pscId);
      const matching = grants
        .filter((g) => g.estateId === estateId)
        .sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        );
      return matching[0] ?? null;
    }

    return this.prismaGrantsService.findGrantByEstate(estateId, pscId);
  }

  async listGrantsForPsc(pscId: string): Promise<EstateGrant[]> {
    if (!this.estateApiClient.isRemoteSyncEnabled) {
      return this.prismaGrantsService.listGrantsForPsc(pscId);
    }

    const cached = this.cache.get(pscId);
    if (cached && Date.now() - cached.fetchedAt < this.cacheTtlMs) {
      return cached.grants;
    }

    const existingPromise = this.inFlightByPsc.get(pscId);
    if (existingPromise) {
      return existingPromise;
    }

    const loadPromise = (async () => {
      try {
        const response =
          await this.estateApiClient.fetchAccessGrantsAsService(pscId);
        const rawItems = this.extractGrantArray(response);
        const mapped = rawItems.map((item) => this.mapRemoteGrant(item, pscId));

        this.cache.set(pscId, {
          grants: mapped,
          fetchedAt: Date.now(),
        });

        return mapped;
      } catch (err) {
        if (this.isProduction) {
          throw err;
        }
        this.logger.warn(
          `Failed to fetch access grants from Estate API for ${pscId}; falling back to local store: ${(err as Error).message}`,
        );
        return this.prismaGrantsService.listGrantsForPsc(pscId);
      } finally {
        this.inFlightByPsc.delete(pscId);
      }
    })();

    this.inFlightByPsc.set(pscId, loadPromise);
    return loadPromise;
  }

  async createGrant(): Promise<EstateGrant> {
    throw new ForbiddenException(
      'Access grants are managed by the Estate Admin in the Estate API',
    );
  }

  async revokeGrant(): Promise<EstateGrant> {
    throw new ForbiddenException(
      'Access grants are managed by the Estate Admin in the Estate API',
    );
  }

  async extendGrant(): Promise<EstateGrant> {
    throw new ForbiddenException(
      'Access grants are managed by the Estate Admin in the Estate API',
    );
  }

  clearCache(pscId?: string): void {
    if (pscId) {
      this.cache.delete(pscId);
    } else {
      this.cache.clear();
    }
  }

  private extractGrantArray(response: unknown): Array<Record<string, unknown>> {
    if (Array.isArray(response)) {
      return response as Array<Record<string, unknown>>;
    }
    if (
      response &&
      typeof response === 'object' &&
      Array.isArray((response as { data?: unknown }).data)
    ) {
      return (response as { data: Array<Record<string, unknown>> }).data;
    }
    return [];
  }

  private mapRemoteGrant(
    raw: Record<string, unknown>,
    fallbackPscId: string,
  ): EstateGrant {
    const rawScopes = Array.isArray(raw.scopes)
      ? (raw.scopes as string[])
      : [];
    const scopes = rawScopes.map((s) => fromEstateScope(s));

    const expiresAt = raw.expiresAt
      ? new Date(String(raw.expiresAt))
      : new Date(0);
    const rawStatus = String(raw.status || GrantStatus.ACTIVE).toUpperCase();
    const isExpired = expiresAt <= new Date();
    const status =
      rawStatus === GrantStatus.REVOKED || raw.revokedAt
        ? GrantStatus.REVOKED
        : rawStatus === GrantStatus.EXPIRED || isExpired
          ? GrantStatus.EXPIRED
          : (rawStatus as GrantStatus);

    return {
      id: String(raw.id),
      pscId: String(raw.pscId || fallbackPscId),
      estateId: String(raw.estateId),
      contractId: String(raw.contractId || ''),
      scopes,
      status,
      expiresAt,
      approvedBy: String(raw.approvedBy || 'estate-admin'),
      createdAt: raw.createdAt ? new Date(String(raw.createdAt)) : new Date(),
      revokedAt: raw.revokedAt ? new Date(String(raw.revokedAt)) : undefined,
    };
  }
}
