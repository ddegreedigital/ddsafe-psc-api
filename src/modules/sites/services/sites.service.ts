import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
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

@Injectable()
export class SitesService {
  private sites: Map<string, SiteProfile> = new Map();

  constructor(
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly estateSyncService?: EstateSyncService,
    @Optional() private readonly contractsService?: ContractsService,
  ) {
    // Seed sample site profile for OderaSafe Estate in memory
    const defaultPscId = 'psc-secureforce-001';
    const seedSite: SiteProfile = {
      id: 'site-oderasafe-main',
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

    if (this.contractsService) {
      const contract = await this.contractsService.findById(pscId, dto.contractId);
      if (contract.estateId !== dto.estateId) {
        throw new BadRequestException(
          `Contract ${dto.contractId} belongs to estate ${contract.estateId}, not ${dto.estateId}`,
        );
      }
    }

    let dbCaps: { patrol?: boolean; incidents?: boolean; sos?: boolean } | undefined;
    if (this.prisma?.isDbConnected) {
      try {
        const estate = await this.prisma.estate.findUnique({
          where: { id: dto.estateId },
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
        // Ignore if estate settings unavailable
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

    const id = `site-${Date.now()}`;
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

    const siteProfile: SiteProfile = {
      id,
      pscId,
      estateId: dto.estateId,
      contractId: dto.contractId,
      siteName: dto.siteName,
      address: dto.address,
      securityPosts: posts,
      patrolRequirements: {
        frequencyHours: dto.patrolRequirements.frequencyHours,
        mandatoryCheckpoints: checkpoints,
        notes: dto.patrolRequirements.notes,
      },
      incidentEscalation: dto.incidentEscalation,
      siteStatus: 'AWAITING_AUTHORIZATION',
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.sites.set(id, siteProfile);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscSite.create({
          data: {
            id,
            pscId,
            estateId: dto.estateId,
            contractId: dto.contractId,
            siteName: dto.siteName,
            address: dto.address,
            securityPosts: posts as any,
            patrolRequirements: siteProfile.patrolRequirements as any,
            incidentEscalation: siteProfile.incidentEscalation as any,
            siteStatus: 'AWAITING_AUTHORIZATION',
          },
        });
      } catch {
        // Fallback to in-memory
      }
    }

    await this.estateSyncService?.enqueueSiteDetailsSync(siteProfile);

    return siteProfile;
  }

  async listSites(pscId: string, estateId?: string): Promise<SiteProfile[]> {
    if (this.prisma?.isDbConnected) {
      try {
        const where: any = { pscId };
        if (estateId) where.estateId = estateId;
        const dbSites = await this.prisma.pscSite.findMany({
          where,
          orderBy: { createdAt: 'desc' },
        });
        if (dbSites.length > 0) {
          return dbSites.map((s) => this.mapFromDb(s));
        }
      } catch {
        // Fallback
      }
    }

    let list = Array.from(this.sites.values()).filter((s) => s.pscId === pscId);
    if (estateId) {
      list = list.filter((s) => s.estateId === estateId);
    }
    return list;
  }

  async findById(pscId: string, siteId: string): Promise<SiteProfile> {
    if (this.prisma?.isDbConnected) {
      try {
        const dbSite = await this.prisma.pscSite.findFirst({
          where: { id: siteId, pscId },
        });
        if (dbSite) {
          return this.mapFromDb(dbSite);
        }
      } catch {
        // Fallback
      }
    }

    const site = this.sites.get(siteId);
    if (!site || site.pscId !== pscId) {
      throw new NotFoundException(`Site with ID ${siteId} not found in this PSC`);
    }
    return site;
  }

  async updateStatus(pscId: string, siteId: string, status: SiteStatus): Promise<SiteProfile> {
    const site = await this.findById(pscId, siteId);
    site.siteStatus = status;
    site.updatedAt = new Date();
    this.sites.set(siteId, site);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscSite.update({
          where: { id: siteId },
          data: { siteStatus: status as any },
        });
      } catch {
        // Fallback
      }
    }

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
    site.securityPosts.push(post);
    site.updatedAt = new Date();
    this.sites.set(siteId, site);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscSite.update({
          where: { id: siteId },
          data: { securityPosts: site.securityPosts as any },
        });
      } catch {
        // Fallback
      }
    }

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
    site.patrolRequirements.mandatoryCheckpoints.push(checkpoint);
    site.updatedAt = new Date();
    this.sites.set(siteId, site);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscSite.update({
          where: { id: siteId },
          data: { patrolRequirements: site.patrolRequirements as any },
        });
      } catch {
        // Fallback
      }
    }

    await this.estateSyncService?.enqueueSiteDetailsSync(site);

    return site;
  }
}
