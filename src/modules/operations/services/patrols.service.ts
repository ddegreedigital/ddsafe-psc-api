import {
  BadRequestException,
  Inject,
  Injectable,
  Optional,
} from '@nestjs/common';
import {
  EstateGrant,
  GRANTS_PORT,
  IGrantsPort,
} from '../../grants/interfaces/grants-port.interface';
import { GrantScope } from '../../../common/enums/scope.enum';
import { GrantStatus } from '../../../common/enums/status.enum';
import { TtlCache } from '../../../common/cache/ttl-cache';
import { PrismaService } from '../../../common/prisma/prisma.service';
import {
  RecordGuardPositionDto,
  TogglePatrolGpsDto,
} from '../dto/patrol-gps.dto';

export interface PatrolGpsConfig {
  pscId: string;
  estateId: string;
  estateName: string;
  gpsTrackingEnabled: boolean;
  geofenceRadiusMeters: number;
  pingIntervalSeconds: number;
  reason?: string;
  updatedBy: string;
  updatedAt: Date;
}

export interface LiveGuardPosition {
  guardId: string;
  guardName?: string;
  estateId: string;
  latitude: number;
  longitude: number;
  speed?: number;
  heading?: number;
  batteryLevel?: number;
  recordedAt: Date;
}

export interface EstateLiveGuardPositions {
  estateId: string;
  estateName: string;
  gpsTrackingEnabled: boolean;
  geofenceRadiusMeters: number;
  pingIntervalSeconds: number;
  guards: LiveGuardPosition[];
}

@Injectable()
export class PatrolsService {
  private gpsConfigs: Map<string, PatrolGpsConfig> = new Map();
  private livePositions: Map<string, LiveGuardPosition> = new Map();
  private readonly estateNameCache = new TtlCache<string, string>(500, 300_000);

  constructor(
    @Inject(GRANTS_PORT) private readonly grantsPort: IGrantsPort,
    @Optional() private readonly prisma?: PrismaService,
  ) {
    const defaultPscId = 'psc-secureforce-001';
    const defaultEstateId = 'estate-oderasafe';
    this.gpsConfigs.set(`${defaultPscId}:${defaultEstateId}`, {
      pscId: defaultPscId,
      estateId: defaultEstateId,
      estateName: 'OderaSafe Estate',
      gpsTrackingEnabled: true,
      geofenceRadiusMeters: 100,
      pingIntervalSeconds: 30,
      reason: 'Default patrol GPS configuration',
      updatedBy: 'system',
      updatedAt: new Date(),
    });

    this.livePositions.set(`${defaultPscId}:${defaultEstateId}:guard-001`, {
      guardId: 'guard-001',
      guardName: 'Emeka Okafor',
      estateId: defaultEstateId,
      latitude: 6.5244,
      longitude: 3.3792,
      speed: 1.2,
      heading: 90,
      batteryLevel: 88,
      recordedAt: new Date(),
    });
  }

  private configKey(pscId: string, estateId: string): string {
    return `${pscId}:${estateId}`;
  }

  private positionKey(pscId: string, estateId: string, guardId: string): string {
    return `${pscId}:${estateId}:${guardId}`;
  }

  private fallbackEstateName(estateId: string): string {
    return estateId === 'estate-oderasafe'
      ? 'OderaSafe Estate'
      : `Estate ${estateId}`;
  }

  private async resolveEstateNames(
    estateIds: string[],
  ): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    const missing: string[] = [];

    for (const id of new Set(estateIds)) {
      const cached = this.estateNameCache.get(id);
      if (cached) {
        result.set(id, cached);
      } else {
        missing.push(id);
      }
    }

    if (missing.length > 0 && this.prisma?.isDbConnected) {
      try {
        const estates = await this.prisma.estate.findMany({
          where: { id: { in: missing } },
          select: { id: true, name: true },
        });
        for (const est of estates) {
          if (est.name) {
            this.estateNameCache.set(est.id, est.name);
            result.set(est.id, est.name);
          }
        }
      } catch {
        // Fallback
      }
    }

    for (const id of missing) {
      if (!result.has(id)) {
        const fallback = this.fallbackEstateName(id);
        this.estateNameCache.set(id, fallback);
        result.set(id, fallback);
      }
    }

    return result;
  }

  private async resolveEstateName(estateId: string): Promise<string> {
    const names = await this.resolveEstateNames([estateId]);
    return names.get(estateId) || this.fallbackEstateName(estateId);
  }

  private async getAuthorizedGrants(pscId: string): Promise<EstateGrant[]> {
    const grants = await this.grantsPort.listGrantsForPsc(pscId);
    const now = new Date();
    return grants.filter(
      (g) =>
        g.status === GrantStatus.ACTIVE &&
        !g.revokedAt &&
        new Date(g.expiresAt) > now,
    );
  }

  private getOrDefaultConfig(
    pscId: string,
    estateId: string,
    estateName: string,
  ): PatrolGpsConfig {
    const key = this.configKey(pscId, estateId);
    const existing = this.gpsConfigs.get(key);
    if (existing) {
      return { ...existing, estateName: existing.estateName || estateName };
    }
    const created: PatrolGpsConfig = {
      pscId,
      estateId,
      estateName,
      gpsTrackingEnabled: true,
      geofenceRadiusMeters: 100,
      pingIntervalSeconds: 30,
      updatedBy: 'system',
      updatedAt: new Date(),
    };
    this.gpsConfigs.set(key, created);
    return created;
  }

  async getGpsSwitches(
    pscId: string,
    estateId?: string,
  ): Promise<PatrolGpsConfig[]> {
    const authorizedGrants = await this.getAuthorizedGrants(pscId);
    const estateIds = new Set<string>(authorizedGrants.map((g) => g.estateId));

    for (const cfg of this.gpsConfigs.values()) {
      if (cfg.pscId === pscId) {
        estateIds.add(cfg.estateId);
      }
    }

    if (estateId) {
      const name = await this.resolveEstateName(estateId);
      return [this.getOrDefaultConfig(pscId, estateId, name)];
    }

    const uniqueIds = Array.from(estateIds);
    const namesById = await this.resolveEstateNames(uniqueIds);
    return uniqueIds.map((id) =>
      this.getOrDefaultConfig(
        pscId,
        id,
        namesById.get(id) || this.fallbackEstateName(id),
      ),
    );
  }

  async toggleGpsSwitch(
    pscId: string,
    dto: TogglePatrolGpsDto,
    updatedBy: string = 'operations@secureforce.ng',
  ): Promise<PatrolGpsConfig> {
    const estateName = await this.resolveEstateName(dto.estateId);
    const current = this.getOrDefaultConfig(pscId, dto.estateId, estateName);

    const updated: PatrolGpsConfig = {
      ...current,
      estateName,
      gpsTrackingEnabled: dto.gpsTrackingEnabled,
      geofenceRadiusMeters:
        dto.geofenceRadiusMeters ?? current.geofenceRadiusMeters,
      pingIntervalSeconds:
        dto.pingIntervalSeconds ?? current.pingIntervalSeconds,
      reason: dto.reason ?? current.reason,
      updatedBy,
      updatedAt: new Date(),
    };

    this.gpsConfigs.set(this.configKey(pscId, dto.estateId), updated);
    return updated;
  }

  async recordGuardPosition(
    pscId: string,
    dto: RecordGuardPositionDto,
  ): Promise<LiveGuardPosition> {
    const estateName = await this.resolveEstateName(dto.estateId);
    const config = this.getOrDefaultConfig(pscId, dto.estateId, estateName);

    if (!config.gpsTrackingEnabled) {
      throw new BadRequestException(
        `Patrol GPS tracking is currently disabled for estate ${dto.estateId}`,
      );
    }

    const recordedAt = dto.recordedAt ? new Date(dto.recordedAt) : new Date();
    const position: LiveGuardPosition = {
      guardId: dto.guardId,
      estateId: dto.estateId,
      latitude: dto.latitude,
      longitude: dto.longitude,
      speed: dto.speed,
      heading: dto.heading,
      batteryLevel: dto.batteryLevel,
      recordedAt,
    };

    this.livePositions.set(
      this.positionKey(pscId, dto.estateId, dto.guardId),
      position,
    );

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.guardLocation.create({
          data: {
            guardId: dto.guardId,
            estateId: dto.estateId,
            latitude: dto.latitude,
            longitude: dto.longitude,
            speed: dto.speed,
            heading: dto.heading,
            batteryLevel: dto.batteryLevel,
            recordedAt,
          },
        });
      } catch {
        // Graceful fallback when guard/estate is not a Hub foreign-key record
      }
    }

    return position;
  }

  async getLiveGuardPositions(
    pscId: string,
    estateId?: string,
  ): Promise<EstateLiveGuardPositions[]> {
    const authorizedGrants = await this.getAuthorizedGrants(pscId);
    const permittedGrants = authorizedGrants.filter(
      (g) =>
        (g.scopes.includes(GrantScope.PATROL) ||
          g.scopes.includes(GrantScope.SOS_LOCATION)) &&
        (!estateId || g.estateId === estateId),
    );

    if (permittedGrants.length === 0) {
      return [];
    }

    const estateNamesById = await this.resolveEstateNames(
      permittedGrants.map((g) => g.estateId),
    );

    return Promise.all(
      permittedGrants.map(async (grant) => {
        const estateName =
          estateNamesById.get(grant.estateId) ||
          this.fallbackEstateName(grant.estateId);
        const config = this.getOrDefaultConfig(pscId, grant.estateId, estateName);
        const guardMap = new Map<string, LiveGuardPosition>();

        if (config.gpsTrackingEnabled && this.prisma?.isDbConnected) {
          try {
            const rows = await this.prisma.guardLocation.findMany({
              where: { estateId: grant.estateId },
              orderBy: { recordedAt: 'desc' },
              take: 100,
            });
            for (const row of rows) {
              if (!guardMap.has(row.guardId)) {
                guardMap.set(row.guardId, {
                  guardId: row.guardId,
                  estateId: row.estateId,
                  latitude: row.latitude,
                  longitude: row.longitude,
                  speed: row.speed ?? undefined,
                  heading: row.heading ?? undefined,
                  batteryLevel: row.batteryLevel ?? undefined,
                  recordedAt: row.recordedAt,
                });
              }
            }
          } catch {
            // Fallback to in-memory positions
          }
        }

        if (config.gpsTrackingEnabled) {
          for (const [key, pos] of this.livePositions.entries()) {
            if (key.startsWith(`${pscId}:${grant.estateId}:`)) {
              const existing = guardMap.get(pos.guardId);
              if (!existing || pos.recordedAt >= existing.recordedAt) {
                guardMap.set(pos.guardId, pos);
              }
            }
          }
        }

        return {
          estateId: grant.estateId,
          estateName,
          gpsTrackingEnabled: config.gpsTrackingEnabled,
          geofenceRadiusMeters: config.geofenceRadiusMeters,
          pingIntervalSeconds: config.pingIntervalSeconds,
          guards: Array.from(guardMap.values()),
        };
      }),
    );
  }
}
