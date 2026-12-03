import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../../../common/prisma/prisma.service';
import {
  SiteProfile,
  SecurityPost,
  PatrolCheckpoint,
  SiteStatus,
} from '../interfaces/site.interface';
import {
  CreateSiteDto,
  SecurityPostDto,
  PatrolCheckpointDto,
} from '../dto/create-site.dto';
import { EstateSyncService } from '../../psc-integration/services/estate-sync.service';
import { ContractsService } from '../../contracts/services/contracts.service';

const LEGACY_SEED_SITE_ID = 'site-oderasafe-main';
const LEGACY_SEED_PSC_ID = 'psc-secureforce-001';

@Injectable()
export class SitesService {
  private readonly logger = new Logger(SitesService.name);
  private sites: Map<string, SiteProfile> = new Map();

  constructor(
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly estateSyncService?: EstateSyncService,
    @Optional() private readonly contractsService?: ContractsService,
  ) {
    // Seed sample site profile for OderaSafe Estate in memory
    const defaultPscId = LEGACY_SEED_PSC_ID;
    const seedSite: SiteProfile = {
      id: LEGACY_SEED_SITE_ID,
      pscId: defaultPscId,
      estateId: 'estate-oderasafe',
      contractId: 'contract-oderasafe-001',
      siteName: 'OderaSafe Estate Main Campus',
      address: '1 Odera Close, Off Lekki-Epe Expressway, Lagos',
      securityPosts: [
        {
          id: 'post-01',
          postName: 'Main Gate Access & Visitor Screening',
          locationDescription: 'North perimeter entrance',
          requiredGuardsPerShift: 2,
          shiftPatterns: ['DAY_12HR', 'NIGHT_12HR'],
        },
        {
          id: 'post-02',
          postName: 'North Perimeter Beat',
          locationDescription: 'Fence boundary behind Block C',
          requiredGuardsPerShift: 1,
          shiftPatterns: ['DAY_12HR', 'NIGHT_12HR'],
        },
      ],
      patrolRequirements: {
        frequencyHours: 2,
        mandatoryCheckpoints: [
          {
            id: 'cp-01',
            name: 'CP-01 - Water Tower',
            qrOrNfcCode: 'QR-RES-001',
            locationDescription: 'Mounted on utility post adjacent to water tower',
            gpsCoordinates: { latitude: 6.5244, longitude: 3.3792 },
          },
          {
            id: 'cp-02',
            name: 'CP-02 - West Perimeter Gate',
            qrOrNfcCode: 'QR-WEST-002',
            locationDescription: 'Emergency egress gate behind clubhouse',
            gpsCoordinates: { latitude: 6.525, longitude: 3.38 },
          },
        ],
        notes: 'Guards must scan each checkpoint in sequence',
      },
      incidentEscalation: {
        primaryContactName: 'Captain Aliu (PSC Operations)',
        primaryContactPhone: '+2348031112222',
        notifyEstateAdminImmediately: true,
      },
      siteStatus: 'READY_FOR_DEPLOYMENT',
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.sites.set(seedSite.id, seedSite);
  }

  private async isDbReady(): Promise<boolean> {
    if (!this.prisma) {
      return false;
    }
    if (this.prisma.isDbConnected) {
      return true;
    }
    if (typeof this.prisma.ensureConnected === 'function') {
      return this.prisma.ensureConnected();
    }
    return false;
  }

  private mapFromDb(db: any): SiteProfile {
    return {
      id: db.id,
      pscId: db.pscId,
      estateId: db.estateId,
      contractId: db.contractId,
      siteName: db.siteName,
      address: db.address,
      securityPosts: (db.securityPosts as SecurityPost[]) || [],
      patrolRequirements: (db.patrolRequirements as any) || {
        frequencyHours: 2,
        mandatoryCheckpoints: [],
      },
      incidentEscalation: (db.incidentEscalation as any) || undefined,
      siteStatus: db.siteStatus as SiteStatus,
      createdAt: db.createdAt,
      updatedAt: db.updatedAt,
    };
  }

  async createSite(pscId: string, dto: CreateSiteDto): Promise<SiteProfile> {
    if (!dto.securityPosts || dto.securityPosts.length === 0) {
      throw new BadRequestException('At least one security post must be configured for the site');
    }

    const estateId = dto.estateId.trim();
    const dbReady = await this.isDbReady();

    if (this.contractsService) {
      const contract = await this.contractsService.findById(pscId, dto.contractId);
      if (contract.estateId !== estateId) {
        throw new BadRequestException(
          `Contract ${dto.contractId} belongs to estate ${contract.estateId}, not ${estateId}`,
        );
      }
    }

    let dbCaps: { patrol?: boolean; incidents?: boolean; sos?: boolean } | undefined;
    if (dbReady) {
      try {
        const estate = await this.prisma!.estate.findUnique({
          where: { id: estateId },
          select: { settings: true },
        });
        const settingsObj = estate?.settings as Record<string, unknown> | null;
        if (
          settingsObj &&
          typeof settingsObj.subscriptionCapabilities === 'object' &&
          settingsObj.subscriptionCapabilities !== null
        ) {
          dbCaps = settingsObj.subscriptionCapabilities as {
            patrol?: boolean;
            incidents?: boolean;
            sos?: boolean;
          };
        }
      } catch {
        // Ignore if estate settings unavailable (e.g. non-Hub client/firm)
      }
    }

    const capabilities = dto.estateSubscriptionCapabilities || dbCaps;
    if (capabilities) {
      if (
        capabilities.patrol === false &&
        dto.patrolRequirements?.mandatoryCheckpoints?.length > 0
      ) {
        throw new BadRequestException(
          'Estate DDSafe subscription does not support Patrol checkpoints',
        );
      }
      if (
        (capabilities.incidents === false || capabilities.sos === false) &&
        dto.incidentEscalation?.notifyEstateAdminImmediately
      ) {
        throw new BadRequestException(
          'Estate DDSafe subscription does not support Incident Center / SOS escalation',
        );
      }
    }

    const id = `site-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;
    const posts: SecurityPost[] = dto.securityPosts.map((p, idx) => ({
      id: `post-${Date.now()}-${idx + 1}`,
      postName: p.postName,
      locationDescription: p.locationDescription,
      requiredGuardsPerShift: p.requiredGuardsPerShift,
      shiftPatterns: p.shiftPatterns,
    }));

    const checkpoints: PatrolCheckpoint[] = dto.patrolRequirements.mandatoryCheckpoints.map(
      (cp, idx) => ({
        id: `cp-${Date.now()}-${idx + 1}`,
        name: cp.name,
        qrOrNfcCode: cp.qrOrNfcCode,
        locationDescription: cp.locationDescription,
        gpsCoordinates: cp.gpsCoordinates,
      }),
    );

    const patrolRequirements = {
      frequencyHours: dto.patrolRequirements.frequencyHours,
      mandatoryCheckpoints: checkpoints,
      notes: dto.patrolRequirements.notes,
    };

    let siteProfile: SiteProfile;
    if (dbReady) {
      try {
        const created = await this.prisma!.pscSite.create({
          data: {
            id,
            pscId,
            estateId,
            contractId: dto.contractId,
            siteName: dto.siteName,
            address: dto.address,
            securityPosts: posts as any,
            patrolRequirements: patrolRequirements as any,
            incidentEscalation: dto.incidentEscalation as any,
            siteStatus: 'AWAITING_AUTHORIZATION',
          },
        });
        siteProfile = this.mapFromDb(created);
      } catch (err: any) {
        if (err?.code === 'P2003') {
          this.logger.error(
            `Foreign key violation creating site (pscId=${pscId}, contractId=${dto.contractId}, estateId=${estateId}): ${err.message}`,
          );
          throw new BadRequestException(
            `Unable to create site: referenced PSC or contract (${dto.contractId}) does not exist`,
          );
        }
        this.logger.error(
          `Failed to persist site to PostgreSQL (pscId=${pscId}, contractId=${dto.contractId}): ${err?.message || err}`,
        );
        throw err;
      }
    } else {
      siteProfile = {
        id,
        pscId,
        estateId,
        contractId: dto.contractId,
        siteName: dto.siteName,
        address: dto.address,
        securityPosts: posts,
        patrolRequirements,
        incidentEscalation: dto.incidentEscalation,
        siteStatus: 'AWAITING_AUTHORIZATION',
        createdAt: new Date(),
        updatedAt: new Date(),
      };
    }

    this.sites.set(id, siteProfile);

    await this.estateSyncService?.enqueueSiteDetailsSync(siteProfile);

    return siteProfile;
  }

  async listSites(pscId: string, estateId?: string): Promise<SiteProfile[]> {
    if (await this.isDbReady()) {
      try {
        const where: any = { pscId };
        if (estateId) where.estateId = estateId;
        const dbSites = await this.prisma!.pscSite.findMany({
          where,
          orderBy: { createdAt: 'desc' },
        });
        return dbSites.map((s) => this.mapFromDb(s));
      } catch (err) {
        this.logger.error(
          `Failed to list sites from PostgreSQL for pscId=${pscId}: ${(err as Error).message}`,
        );
        throw err;
      }
    }

    let list = Array.from(this.sites.values()).filter((s) => s.pscId === pscId);
    if (estateId) {
      list = list.filter((s) => s.estateId === estateId);
    }
    return list;
  }

  async findById(pscId: string, siteId: string): Promise<SiteProfile> {
    if (await this.isDbReady()) {
      try {
        const dbSite = await this.prisma!.pscSite.findFirst({
          where: { id: siteId, pscId },
        });
        if (dbSite) {
          return this.mapFromDb(dbSite);
        }
      } catch (err) {
        this.logger.error(
          `Failed to fetch site ${siteId} from PostgreSQL for pscId=${pscId}: ${(err as Error).message}`,
        );
        throw err;
      }

      if (siteId === LEGACY_SEED_SITE_ID && pscId === LEGACY_SEED_PSC_ID) {
        const seedSite = this.sites.get(siteId);
        if (seedSite) {
          return seedSite;
        }
      }

      throw new NotFoundException(`Site with ID ${siteId} not found in this PSC`);
    }

    const site = this.sites.get(siteId);
    if (!site || site.pscId !== pscId) {
      throw new NotFoundException(`Site with ID ${siteId} not found in this PSC`);
    }
    return site;
  }

  async updateStatus(pscId: string, siteId: string, status: SiteStatus): Promise<SiteProfile> {
    const site = await this.findById(pscId, siteId);

    if (await this.isDbReady()) {
      try {
        const updatedRow = await this.prisma!.pscSite.update({
          where: { id: siteId },
          data: { siteStatus: status as any },
        });
        const mapped = this.mapFromDb(updatedRow);
        this.sites.set(siteId, mapped);
        await this.estateSyncService?.enqueueSiteDetailsSync(mapped);
        return mapped;
      } catch (err: any) {
        if (err?.code === 'P2025' && siteId === LEGACY_SEED_SITE_ID) {
          // Legacy in-memory staging seed may not exist in PostgreSQL
        } else {
          this.logger.error(
            `Failed to update site ${siteId} status in PostgreSQL: ${err?.message || err}`,
          );
          throw err;
        }
      }
    }

    site.siteStatus = status;
    site.updatedAt = new Date();
    this.sites.set(siteId, site);

    await this.estateSyncService?.enqueueSiteDetailsSync(site);

    return site;
  }

  async addSecurityPost(
    pscId: string,
    siteId: string,
    dto: SecurityPostDto,
  ): Promise<SiteProfile> {
    const site = await this.findById(pscId, siteId);
    const post: SecurityPost = {
      id: `post-${Date.now()}`,
      postName: dto.postName,
      locationDescription: dto.locationDescription,
      requiredGuardsPerShift: dto.requiredGuardsPerShift,
      shiftPatterns: dto.shiftPatterns,
    };
    const updatedPosts = [...site.securityPosts, post];

    if (await this.isDbReady()) {
      try {
        const updatedRow = await this.prisma!.pscSite.update({
          where: { id: siteId },
          data: { securityPosts: updatedPosts as any },
        });
        const mapped = this.mapFromDb(updatedRow);
        this.sites.set(siteId, mapped);
        await this.estateSyncService?.enqueueSiteDetailsSync(mapped);
        return mapped;
      } catch (err: any) {
        if (err?.code === 'P2025' && siteId === LEGACY_SEED_SITE_ID) {
          // Legacy in-memory staging seed may not exist in PostgreSQL
        } else {
          this.logger.error(
            `Failed to add security post to site ${siteId} in PostgreSQL: ${err?.message || err}`,
          );
          throw err;
        }
      }
    }

    site.securityPosts = updatedPosts;
    site.updatedAt = new Date();
    this.sites.set(siteId, site);

    await this.estateSyncService?.enqueueSiteDetailsSync(site);

    return site;
  }

  async addCheckpoint(
    pscId: string,
    siteId: string,
    dto: PatrolCheckpointDto,
  ): Promise<SiteProfile> {
    const site = await this.findById(pscId, siteId);
    const checkpoint: PatrolCheckpoint = {
      id: `cp-${Date.now()}`,
      name: dto.name,
      qrOrNfcCode: dto.qrOrNfcCode,
      locationDescription: dto.locationDescription,
      gpsCoordinates: dto.gpsCoordinates,
    };
    const updatedPatrol = {
      ...site.patrolRequirements,
      mandatoryCheckpoints: [...site.patrolRequirements.mandatoryCheckpoints, checkpoint],
    };

    if (await this.isDbReady()) {
      try {
        const updatedRow = await this.prisma!.pscSite.update({
          where: { id: siteId },
          data: { patrolRequirements: updatedPatrol as any },
        });
        const mapped = this.mapFromDb(updatedRow);
        this.sites.set(siteId, mapped);
        await this.estateSyncService?.enqueueSiteDetailsSync(mapped);
        return mapped;
      } catch (err: any) {
        if (err?.code === 'P2025' && siteId === LEGACY_SEED_SITE_ID) {
          // Legacy in-memory staging seed may not exist in PostgreSQL
        } else {
          this.logger.error(
            `Failed to add checkpoint to site ${siteId} in PostgreSQL: ${err?.message || err}`,
          );
          throw err;
        }
      }
    }

    site.patrolRequirements = updatedPatrol;
    site.updatedAt = new Date();
    this.sites.set(siteId, site);

    await this.estateSyncService?.enqueueSiteDetailsSync(site);

    return site;
  }
}
