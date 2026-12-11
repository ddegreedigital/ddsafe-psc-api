import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { UserRole } from '../../../common/enums/role.enum';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { AuthService } from '../../auth/services/auth.service';
import { ContractsService } from '../../contracts/services/contracts.service';
import {
  GRANTS_PORT,
  IGrantsPort,
} from '../../grants/interfaces/grants-port.interface';
import {
  ClientEstateOnboardingStatus,
  ClientStatus,
  ClientType,
  CommChannel,
  CommDirection,
  CreateClientCommDto,
  CreateClientEstateDto,
  CreateClientLoginDto,
  CreateClientOrgDto,
  CreateClientRatingDto,
  RespondClientRatingDto,
  UpdateClientCommDto,
  UpdateClientEstateDto,
  UpdateClientOrgDto,
} from '../dto/client-crm.dto';

export interface ClientOrgRecord {
  id: string;
  pscId: string;
  organizationName: string;
  tradingName?: string;
  clientType: ClientType;
  rcOrTinNumber?: string;
  primaryContactName: string;
  primaryContactEmail: string;
  primaryContactPhone: string;
  billingAddress: string;
  city: string;
  state: string;
  logoUrl?: string;
  accountManagerUserId?: string;
  status: ClientStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface ClientEstateRecord {
  id: string;
  pscId: string;
  clientId?: string;
  hubEstateId?: string;
  branchOrEstateName: string;
  branchCode: string;
  address: string;
  city: string;
  state: string;
  totalUnitsOrHouses: number;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  onboardingStatus: ClientEstateOnboardingStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface ClientCommRecord {
  id: string;
  pscId: string;
  clientId?: string;
  estateId?: string;
  channel: CommChannel;
  direction: CommDirection;
  subject: string;
  summary: string;
  contactPersonName: string;
  loggedByUserId: string;
  followUpDate?: Date;
  followUpCompleted: boolean;
  attachmentUrls: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface ClientRatingRecord {
  id: string;
  pscId: string;
  estateId: string;
  clientId?: string;
  contractId?: string;
  period?: string;
  overallStars: number;
  guardConductStars?: number;
  punctualityStars?: number;
  incidentResponseStars?: number;
  supervisionStars?: number;
  comment?: string;
  submittedByUserId: string;
  submittedByName: string;
  submittedByRole: string;
  pscResponse?: string;
  respondedByUserId?: string;
  respondedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class ClientCrmService {
  private readonly clients: Map<string, ClientOrgRecord> = new Map();
  private readonly estates: Map<string, ClientEstateRecord> = new Map();
  private readonly comms: Map<string, ClientCommRecord> = new Map();
  private readonly ratings: Map<string, ClientRatingRecord> = new Map();

  constructor(
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly contractsService?: ContractsService,
    @Optional() @Inject(GRANTS_PORT) private readonly grantsPort?: IGrantsPort,
    @Optional() private readonly authService?: AuthService,
  ) {
    const defaultPscId = 'psc-secureforce-001';
    const seedClient: ClientOrgRecord = {
      id: 'client-oderasafe-001',
      pscId: defaultPscId,
      organizationName: 'OderaSafe Residents Association',
      tradingName: 'OderaSafe Estate',
      clientType: ClientType.RESIDENTIAL_ESTATE,
      rcOrTinNumber: 'CAC-IT-990122',
      primaryContactName: 'OderaSafe Estate Admin',
      primaryContactEmail: 'estate.admin@oderasafe.com',
      primaryContactPhone: '+2348090001122',
      billingAddress: 'Plot 12, OderaSafe Close, Lekki Phase 1',
      city: 'Lekki',
      state: 'Lagos',
      status: ClientStatus.ACTIVE,
      createdAt: new Date('2026-01-01T09:00:00Z'),
      updatedAt: new Date('2026-01-01T09:00:00Z'),
    };
    this.clients.set(seedClient.id, seedClient);

    const seedEstate: ClientEstateRecord = {
      id: 'cest-oderasafe-001',
      pscId: defaultPscId,
      clientId: seedClient.id,
      hubEstateId: 'estate-oderasafe',
      branchOrEstateName: 'OderaSafe Estate',
      branchCode: 'EST-ODERA-01',
      address: 'Plot 12, OderaSafe Close, Lekki Phase 1, Lagos',
      city: 'Lekki',
      state: 'Lagos',
      totalUnitsOrHouses: 180,
      contactName: 'OderaSafe Estate Admin',
      contactEmail: 'estate.admin@oderasafe.com',
      contactPhone: '+2348090001122',
      onboardingStatus: ClientEstateOnboardingStatus.ACTIVE,
      createdAt: new Date('2026-01-01T09:00:00Z'),
      updatedAt: new Date('2026-01-01T09:00:00Z'),
    };
    this.estates.set(seedEstate.id, seedEstate);

    const seedComm: ClientCommRecord = {
      id: 'comm-001',
      pscId: defaultPscId,
      clientId: seedClient.id,
      estateId: 'estate-oderasafe',
      channel: CommChannel.MEETING,
      direction: CommDirection.OUTBOUND,
      subject: 'Monthly Security Operations Review',
      summary: 'Reviewed October attendance metrics and gate patrol coverage.',
      contactPersonName: 'OderaSafe Estate Admin',
      loggedByUserId: 'user-psc-admin-001',
      followUpCompleted: true,
      attachmentUrls: [],
      createdAt: new Date('2026-10-15T10:00:00Z'),
      updatedAt: new Date('2026-10-15T10:00:00Z'),
    };
    this.comms.set(seedComm.id, seedComm);

    const seedRating: ClientRatingRecord = {
      id: 'rat-001',
      pscId: defaultPscId,
      estateId: 'estate-oderasafe',
      clientId: seedClient.id,
      contractId: 'contract-oderasafe-001',
      period: '2026-10',
      overallStars: 5,
      guardConductStars: 5,
      punctualityStars: 5,
      incidentResponseStars: 4,
      supervisionStars: 5,
      comment: 'Guards are courteous and proactive at all estate gates.',
      submittedByUserId: 'hub-estate-admin-001',
      submittedByName: 'OderaSafe Estate Admin',
      submittedByRole: 'ESTATE_ADMIN',
      createdAt: new Date('2026-10-20T12:00:00Z'),
      updatedAt: new Date('2026-10-20T12:00:00Z'),
    };
    this.ratings.set(seedRating.id, seedRating);
  }

  // --- Client Organizations ---
  async listClients(pscId: string, status?: string): Promise<ClientOrgRecord[]> {
    const merged = new Map<string, ClientOrgRecord>();
    if (this.prisma?.isDbConnected) {
      const rows = await this.prisma.pscClientOrganization
        .findMany({
          where: {
            pscId,
            ...(status ? { status } : {}),
          },
          orderBy: { createdAt: 'desc' },
        })
        .catch(() => []);
      for (const r of rows) {
        const m: ClientOrgRecord = {
          id: r.id,
          pscId: r.pscId,
          organizationName: r.organizationName,
          tradingName: r.tradingName || undefined,
          clientType: r.clientType as ClientType,
          rcOrTinNumber: r.rcOrTinNumber || undefined,
          primaryContactName: r.primaryContactName,
          primaryContactEmail: r.primaryContactEmail,
          primaryContactPhone: r.primaryContactPhone,
          billingAddress: r.billingAddress,
          city: r.city,
          state: r.state,
          logoUrl: r.logoUrl || undefined,
          accountManagerUserId: r.accountManagerUserId || undefined,
          status: r.status as ClientStatus,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        };
        merged.set(m.id, m);
        this.clients.set(m.id, m);
      }
    }

    for (const c of this.clients.values()) {
      if (c.pscId === pscId && !merged.has(c.id)) {
        if (!status || c.status === status) {
          merged.set(c.id, c);
        }
      }
    }
    return Array.from(merged.values());
  }

  async createClient(
    pscId: string,
    dto: CreateClientOrgDto,
  ): Promise<ClientOrgRecord> {
    const id = `client-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date();
    const record: ClientOrgRecord = {
      id,
      pscId,
      organizationName: dto.organizationName,
      tradingName: dto.tradingName,
      clientType: dto.clientType,
      rcOrTinNumber: dto.rcOrTinNumber,
      primaryContactName: dto.primaryContactName,
      primaryContactEmail: dto.primaryContactEmail.toLowerCase(),
      primaryContactPhone: dto.primaryContactPhone,
      billingAddress: dto.billingAddress,
      city: dto.city,
      state: dto.state,
      logoUrl: dto.logoUrl,
      accountManagerUserId: dto.accountManagerUserId,
      status: dto.status ?? ClientStatus.ACTIVE,
      createdAt: now,
      updatedAt: now,
    };
    this.clients.set(id, record);
    if (this.prisma?.isDbConnected) {
      await this.prisma.pscClientOrganization
        .create({
          data: {
            id,
            pscId,
            organizationName: record.organizationName,
            tradingName: record.tradingName ?? null,
            clientType: record.clientType,
            rcOrTinNumber: record.rcOrTinNumber ?? null,
            primaryContactName: record.primaryContactName,
            primaryContactEmail: record.primaryContactEmail,
            primaryContactPhone: record.primaryContactPhone,
            billingAddress: record.billingAddress,
            city: record.city,
            state: record.state,
            logoUrl: record.logoUrl ?? null,
            accountManagerUserId: record.accountManagerUserId ?? null,
            status: record.status,
          },
        })
        .catch(() => {});
    }
    return record;
  }

  async getClient(pscId: string, id: string): Promise<ClientOrgRecord> {
    const cached = this.clients.get(id);
    if (cached && cached.pscId === pscId) {
      return cached;
    }
    if (this.prisma?.isDbConnected) {
      const r = await this.prisma.pscClientOrganization
        .findFirst({ where: { id, pscId } })
        .catch(() => null);
      if (r) {
        const m: ClientOrgRecord = {
          id: r.id,
          pscId: r.pscId,
          organizationName: r.organizationName,
          tradingName: r.tradingName || undefined,
          clientType: r.clientType as ClientType,
          rcOrTinNumber: r.rcOrTinNumber || undefined,
          primaryContactName: r.primaryContactName,
          primaryContactEmail: r.primaryContactEmail,
          primaryContactPhone: r.primaryContactPhone,
          billingAddress: r.billingAddress,
          city: r.city,
          state: r.state,
          logoUrl: r.logoUrl || undefined,
          accountManagerUserId: r.accountManagerUserId || undefined,
          status: r.status as ClientStatus,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        };
        this.clients.set(m.id, m);
        return m;
      }
    }
    throw new NotFoundException(`Client organization ${id} not found`);
  }

  async updateClient(
    pscId: string,
    id: string,
    dto: UpdateClientOrgDto,
  ): Promise<ClientOrgRecord> {
    const existing = await this.getClient(pscId, id);
    const updated: ClientOrgRecord = {
      ...existing,
      ...dto,
      updatedAt: new Date(),
    };
    this.clients.set(id, updated);
    if (this.prisma?.isDbConnected) {
      await this.prisma.pscClientOrganization
        .update({
          where: { id },
          data: {
            organizationName: updated.organizationName,
            tradingName: updated.tradingName ?? null,
            primaryContactName: updated.primaryContactName,
            primaryContactEmail: updated.primaryContactEmail,
            primaryContactPhone: updated.primaryContactPhone,
            billingAddress: updated.billingAddress,
            status: updated.status,
            accountManagerUserId: updated.accountManagerUserId ?? null,
          },
        })
        .catch(() => {});
    }
    return updated;
  }

  /**
   * Provisions an ESTATE_ADMIN Client Portal login for a client organization
   * via AuthService.inviteUser (DDSafe Identity Service onboarding).
   */
  async createClientLogin(
    pscId: string,
    clientId: string,
    dto: CreateClientLoginDto,
  ) {
    if (!this.authService) {
      throw new ServiceUnavailableException(
        'AuthService is unavailable to provision client login',
      );
    }

    const client = await this.getClient(pscId, clientId);
    let estateId = dto.estateId?.trim();
    if (!estateId) {
      const estates = await this.listClientEstates(pscId);
      const linked = estates.find((e) => e.clientId === clientId);
      estateId = linked?.hubEstateId || linked?.id;
    }
    if (!estateId) {
      throw new BadRequestException(
        'estateId is required when the client organization has no linked estate',
      );
    }

    const inviteResult = await this.authService.inviteUser(pscId, {
      fullName: dto.fullName?.trim() || client.primaryContactName,
      email: (dto.email?.trim() || client.primaryContactEmail).toLowerCase(),
      phone: dto.phone?.trim() || client.primaryContactPhone,
      jobTitle: dto.jobTitle?.trim() || 'Estate Administrator',
      role: UserRole.ESTATE_ADMIN,
      estateId,
      password: dto.password,
    });

    return {
      clientId,
      estateId,
      ...inviteResult,
    };
  }

  // --- Client Estates ---
  async listClientEstates(pscId: string) {
    const merged = new Map<string, ClientEstateRecord>();
    const [rows, grants, contracts] = await Promise.all([
      this.prisma?.isDbConnected
        ? this.prisma.pscClientEstate
            .findMany({ where: { pscId }, orderBy: { createdAt: 'desc' } })
            .catch(() => [])
        : Promise.resolve([]),
      this.grantsPort
        ? this.grantsPort.listGrantsForPsc(pscId).then((g) => g || [])
        : Promise.resolve([]),
      this.contractsService
        ? this.contractsService.listContracts(pscId)
        : Promise.resolve([]),
    ]);

    for (const r of rows) {
      const m: ClientEstateRecord = {
        id: r.id,
        pscId: r.pscId,
        clientId: r.clientId || undefined,
        hubEstateId: r.hubEstateId || undefined,
        branchOrEstateName: r.branchOrEstateName,
        branchCode: r.branchCode,
        address: r.address,
        city: r.city,
        state: r.state,
        totalUnitsOrHouses: r.totalUnitsOrHouses,
        contactName: r.contactName,
        contactEmail: r.contactEmail,
        contactPhone: r.contactPhone,
        onboardingStatus: r.onboardingStatus as ClientEstateOnboardingStatus,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      };
      merged.set(m.id, m);
      this.estates.set(m.id, m);
    }

    for (const e of this.estates.values()) {
      if (e.pscId === pscId && !merged.has(e.id)) merged.set(e.id, e);
    }

    return Array.from(merged.values()).map((est) => {
      const linkedGrant = est.hubEstateId
        ? grants.find((g) => g.estateId === est.hubEstateId)
        : undefined;
      const linkedContract = contracts.find(
        (c) =>
          (est.hubEstateId && c.estateId === est.hubEstateId) ||
          c.estateId === est.id,
      );
      return {
        ...est,
        hubGrantStatus: linkedGrant?.status || null,
        contractStatus: linkedContract?.contractStatus || null,
        contractId: linkedContract?.id || null,
      };
    });
  }

  async createClientEstate(
    pscId: string,
    dto: CreateClientEstateDto,
  ): Promise<ClientEstateRecord> {
    const id = `cest-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date();
    const record: ClientEstateRecord = {
      id,
      pscId,
      clientId: dto.clientId,
      hubEstateId: dto.hubEstateId,
      branchOrEstateName: dto.branchOrEstateName,
      branchCode: dto.branchCode,
      address: dto.address,
      city: dto.city,
      state: dto.state,
      totalUnitsOrHouses: dto.totalUnitsOrHouses ?? 0,
      contactName: dto.contactName,
      contactEmail: dto.contactEmail.toLowerCase(),
      contactPhone: dto.contactPhone,
      onboardingStatus:
        dto.onboardingStatus ?? ClientEstateOnboardingStatus.PROSPECT,
      createdAt: now,
      updatedAt: now,
    };
    this.estates.set(id, record);
    if (this.prisma?.isDbConnected) {
      await this.prisma.pscClientEstate
        .create({
          data: {
            id,
            pscId,
            clientId: record.clientId ?? null,
            hubEstateId: record.hubEstateId ?? null,
            branchOrEstateName: record.branchOrEstateName,
            branchCode: record.branchCode,
            address: record.address,
            city: record.city,
            state: record.state,
            totalUnitsOrHouses: record.totalUnitsOrHouses,
            contactName: record.contactName,
            contactEmail: record.contactEmail,
            contactPhone: record.contactPhone,
            onboardingStatus: record.onboardingStatus,
          },
        })
        .catch(() => {});
    }
    return record;
  }

  async getClientEstate(pscId: string, id: string) {
    const cached = this.estates.get(id);
    if (cached && cached.pscId === pscId) {
      return cached;
    }
    if (this.prisma?.isDbConnected) {
      const r = await this.prisma.pscClientEstate
        .findFirst({ where: { id, pscId } })
        .catch(() => null);
      if (r) {
        const m: ClientEstateRecord = {
          id: r.id,
          pscId: r.pscId,
          clientId: r.clientId || undefined,
          hubEstateId: r.hubEstateId || undefined,
          branchOrEstateName: r.branchOrEstateName,
          branchCode: r.branchCode,
          address: r.address,
          city: r.city,
          state: r.state,
          totalUnitsOrHouses: r.totalUnitsOrHouses,
          contactName: r.contactName,
          contactEmail: r.contactEmail,
          contactPhone: r.contactPhone,
          onboardingStatus: r.onboardingStatus as ClientEstateOnboardingStatus,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        };
        this.estates.set(m.id, m);
        return m;
      }
    }
    throw new NotFoundException(`Client estate ${id} not found`);
  }

  async updateClientEstate(
    pscId: string,
    id: string,
    dto: UpdateClientEstateDto,
  ): Promise<ClientEstateRecord> {
    const existing = await this.getClientEstate(pscId, id);
    const updated: ClientEstateRecord = {
      ...existing,
      ...(dto.hubEstateId !== undefined ? { hubEstateId: dto.hubEstateId } : {}),
      ...(dto.branchOrEstateName !== undefined
        ? { branchOrEstateName: dto.branchOrEstateName }
        : {}),
      ...(dto.totalUnitsOrHouses !== undefined
        ? { totalUnitsOrHouses: dto.totalUnitsOrHouses }
        : {}),
      ...(dto.contactName !== undefined ? { contactName: dto.contactName } : {}),
      ...(dto.contactEmail !== undefined
        ? { contactEmail: dto.contactEmail.toLowerCase() }
        : {}),
      ...(dto.contactPhone !== undefined
        ? { contactPhone: dto.contactPhone }
        : {}),
      ...(dto.onboardingStatus !== undefined
        ? { onboardingStatus: dto.onboardingStatus }
        : {}),
      updatedAt: new Date(),
    };
    this.estates.set(id, updated);
    if (this.prisma?.isDbConnected) {
      await this.prisma.pscClientEstate
        .update({
          where: { id },
          data: {
            hubEstateId: updated.hubEstateId ?? null,
            branchOrEstateName: updated.branchOrEstateName,
            totalUnitsOrHouses: updated.totalUnitsOrHouses,
            contactName: updated.contactName,
            contactEmail: updated.contactEmail,
            contactPhone: updated.contactPhone,
            onboardingStatus: updated.onboardingStatus,
          },
        })
        .catch(() => {});
    }
    return updated;
  }

  // --- Client Communications ---
  async listComms(
    pscId: string,
    filters?: { clientId?: string; estateId?: string; channel?: string },
  ): Promise<ClientCommRecord[]> {
    const merged = new Map<string, ClientCommRecord>();
    if (this.prisma?.isDbConnected) {
      const rows = await this.prisma.pscClientCommunication
        .findMany({
          where: {
            pscId,
            ...(filters?.clientId ? { clientId: filters.clientId } : {}),
            ...(filters?.estateId ? { estateId: filters.estateId } : {}),
            ...(filters?.channel ? { channel: filters.channel } : {}),
          },
          orderBy: { createdAt: 'desc' },
        })
        .catch(() => []);
      for (const r of rows) {
        const m: ClientCommRecord = {
          id: r.id,
          pscId: r.pscId,
          clientId: r.clientId || undefined,
          estateId: r.estateId || undefined,
          channel: r.channel as CommChannel,
          direction: r.direction as CommDirection,
          subject: r.subject,
          summary: r.summary,
          contactPersonName: r.contactPersonName,
          loggedByUserId: r.loggedByUserId,
          followUpDate: r.followUpDate || undefined,
          followUpCompleted: Boolean(r.followUpCompleted),
          attachmentUrls: Array.isArray(r.attachmentUrls)
            ? (r.attachmentUrls as string[])
            : [],
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        };
        merged.set(m.id, m);
        this.comms.set(m.id, m);
      }
    }

    for (const c of this.comms.values()) {
      if (c.pscId !== pscId || merged.has(c.id)) continue;
      if (filters?.clientId && c.clientId !== filters.clientId) continue;
      if (filters?.estateId && c.estateId !== filters.estateId) continue;
      if (filters?.channel && c.channel !== filters.channel) continue;
      merged.set(c.id, c);
    }

    return Array.from(merged.values()).sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    );
  }

  async createComm(
    pscId: string,
    dto: CreateClientCommDto,
    loggedByUserId: string,
  ): Promise<ClientCommRecord> {
    const id = `comm-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date();
    const record: ClientCommRecord = {
      id,
      pscId,
      clientId: dto.clientId,
      estateId: dto.estateId,
      channel: dto.channel,
      direction: dto.direction,
      subject: dto.subject,
      summary: dto.summary,
      contactPersonName: dto.contactPersonName,
      loggedByUserId,
      followUpDate: dto.followUpDate ? new Date(dto.followUpDate) : undefined,
      followUpCompleted: false,
      attachmentUrls: dto.attachmentUrls || [],
      createdAt: now,
      updatedAt: now,
    };
    this.comms.set(id, record);
    if (this.prisma?.isDbConnected) {
      await this.prisma.pscClientCommunication
        .create({
          data: {
            id,
            pscId,
            clientId: record.clientId ?? null,
            estateId: record.estateId ?? null,
            channel: record.channel,
            direction: record.direction,
            subject: record.subject,
            summary: record.summary,
            contactPersonName: record.contactPersonName,
            loggedByUserId,
            followUpDate: record.followUpDate ?? null,
            followUpCompleted: false,
            attachmentUrls: record.attachmentUrls as any,
          },
        })
        .catch(() => {});
    }
    return record;
  }

  async updateComm(
    pscId: string,
    id: string,
    dto: UpdateClientCommDto,
  ): Promise<ClientCommRecord> {
    let existing = this.comms.get(id);
    if ((!existing || existing.pscId !== pscId) && this.prisma?.isDbConnected) {
      const r = await this.prisma.pscClientCommunication
        .findFirst({ where: { id, pscId } })
        .catch(() => null);
      if (r) {
        existing = {
          id: r.id,
          pscId: r.pscId,
          clientId: r.clientId || undefined,
          estateId: r.estateId || undefined,
          channel: r.channel as CommChannel,
          direction: r.direction as CommDirection,
          subject: r.subject,
          summary: r.summary,
          contactPersonName: r.contactPersonName,
          loggedByUserId: r.loggedByUserId,
          followUpDate: r.followUpDate || undefined,
          followUpCompleted: Boolean(r.followUpCompleted),
          attachmentUrls: Array.isArray(r.attachmentUrls)
            ? (r.attachmentUrls as string[])
            : [],
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        };
        this.comms.set(existing.id, existing);
      }
    }
    if (!existing || existing.pscId !== pscId)
      throw new NotFoundException(`Communication log ${id} not found`);

    const updated: ClientCommRecord = {
      ...existing,
      ...(dto.followUpCompleted !== undefined
        ? { followUpCompleted: dto.followUpCompleted }
        : {}),
      ...(dto.summary !== undefined ? { summary: dto.summary } : {}),
      updatedAt: new Date(),
    };
    this.comms.set(id, updated);
    if (this.prisma?.isDbConnected) {
      await this.prisma.pscClientCommunication
        .update({
          where: { id },
          data: {
            followUpCompleted: updated.followUpCompleted,
            summary: updated.summary,
          },
        })
        .catch(() => {});
    }
    return updated;
  }

  // --- Client Star Ratings ---
  async listRatings(filters: {
    pscId?: string;
    estateId?: string;
    clientId?: string;
    period?: string;
  }) {
    const merged = new Map<string, ClientRatingRecord>();
    if (this.prisma?.isDbConnected) {
      const rows = await this.prisma.pscClientRating
        .findMany({
          where: {
            ...(filters.pscId ? { pscId: filters.pscId } : {}),
            ...(filters.estateId ? { estateId: filters.estateId } : {}),
            ...(filters.clientId ? { clientId: filters.clientId } : {}),
            ...(filters.period ? { period: filters.period } : {}),
          },
          orderBy: { createdAt: 'desc' },
        })
        .catch(() => []);
      for (const r of rows) {
        const m: ClientRatingRecord = {
          id: r.id,
          pscId: r.pscId,
          estateId: r.estateId,
          clientId: r.clientId || undefined,
          contractId: r.contractId || undefined,
          period: r.period || undefined,
          overallStars: r.overallStars,
          guardConductStars: r.guardConductStars ?? undefined,
          punctualityStars: r.punctualityStars ?? undefined,
          incidentResponseStars: r.incidentResponseStars ?? undefined,
          supervisionStars: r.supervisionStars ?? undefined,
          comment: r.comment || undefined,
          submittedByUserId: r.submittedByUserId,
          submittedByName: r.submittedByName,
          submittedByRole: r.submittedByRole,
          pscResponse: r.pscResponse || undefined,
          respondedByUserId: r.respondedByUserId || undefined,
          respondedAt: r.respondedAt || undefined,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        };
        merged.set(m.id, m);
        this.ratings.set(m.id, m);
      }
    }

    for (const r of this.ratings.values()) {
      if (merged.has(r.id)) continue;
      if (filters.pscId && r.pscId !== filters.pscId) continue;
      if (filters.estateId && r.estateId !== filters.estateId) continue;
      if (filters.clientId && r.clientId !== filters.clientId) continue;
      if (filters.period && r.period !== filters.period) continue;
      merged.set(r.id, r);
    }

    const items = Array.from(merged.values()).sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    );

    const distribution: Record<string, number> = {
      '1': 0,
      '2': 0,
      '3': 0,
      '4': 0,
      '5': 0,
    };
    let sumStars = 0;
    for (const item of items) {
      sumStars += item.overallStars;
      distribution[String(item.overallStars)] =
        (distribution[String(item.overallStars)] || 0) + 1;
    }
    const averageOverallStars =
      items.length > 0
        ? Math.round((sumStars / items.length) * 100) / 100
        : 0;

    return {
      items,
      meta: {
        total: items.length,
        averageOverallStars,
        distribution,
      },
    };
  }

  async createRating(params: {
    pscId?: string;
    dto: CreateClientRatingDto;
    submittedByUserId: string;
    submittedByName: string;
    submittedByRole: string;
  }): Promise<ClientRatingRecord> {
    let resolvedPscId = params.pscId || params.dto.pscId;
    if (!resolvedPscId && this.contractsService) {
      const estateContracts = await this.contractsService.listContractsByEstate(
        params.dto.estateId,
      );
      if (estateContracts.length > 0) {
        resolvedPscId = estateContracts[0].pscId;
      }
    }
    resolvedPscId = resolvedPscId || 'psc-secureforce-001';

    const id = `rat-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date();
    const record: ClientRatingRecord = {
      id,
      pscId: resolvedPscId,
      estateId: params.dto.estateId,
      clientId: params.dto.clientId,
      contractId: params.dto.contractId,
      period: params.dto.period,
      overallStars: params.dto.overallStars,
      guardConductStars: params.dto.guardConductStars,
      punctualityStars: params.dto.punctualityStars,
      incidentResponseStars: params.dto.incidentResponseStars,
      supervisionStars: params.dto.supervisionStars,
      comment: params.dto.comment,
      submittedByUserId: params.submittedByUserId,
      submittedByName: params.submittedByName,
      submittedByRole: params.submittedByRole,
      createdAt: now,
      updatedAt: now,
    };

    this.ratings.set(id, record);
    if (this.prisma?.isDbConnected) {
      await this.prisma.pscClientRating
        .create({
          data: {
            id,
            pscId: record.pscId,
            estateId: record.estateId,
            clientId: record.clientId ?? null,
            contractId: record.contractId ?? null,
            period: record.period ?? null,
            overallStars: record.overallStars,
            guardConductStars: record.guardConductStars ?? null,
            punctualityStars: record.punctualityStars ?? null,
            incidentResponseStars: record.incidentResponseStars ?? null,
            supervisionStars: record.supervisionStars ?? null,
            comment: record.comment ?? null,
            submittedByUserId: record.submittedByUserId,
            submittedByName: record.submittedByName,
            submittedByRole: record.submittedByRole,
          },
        })
        .catch(() => {});
    }

    return record;
  }

  async respondToRating(
    pscId: string,
    id: string,
    dto: RespondClientRatingDto,
    respondedByUserId: string,
  ): Promise<ClientRatingRecord> {
    const result = await this.listRatings({ pscId });
    const existing = result.items.find((r) => r.id === id);
    if (!existing) throw new NotFoundException(`Client rating ${id} not found`);

    const now = new Date();
    const updated: ClientRatingRecord = {
      ...existing,
      pscResponse: dto.pscResponse,
      respondedByUserId,
      respondedAt: now,
      updatedAt: now,
    };
    this.ratings.set(id, updated);
    if (this.prisma?.isDbConnected) {
      await this.prisma.pscClientRating
        .update({
          where: { id },
          data: {
            pscResponse: dto.pscResponse,
            respondedByUserId,
            respondedAt: now,
          },
        })
        .catch(() => {});
    }
    return updated;
  }
}
