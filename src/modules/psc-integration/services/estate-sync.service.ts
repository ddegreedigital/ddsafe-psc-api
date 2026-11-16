import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import * as crypto from 'crypto';
import { UserRole } from '../../../common/enums/role.enum';
import {
  EstateCompanySyncPayload,
  EstateMemberSyncPayload,
  EstateSiteDetailsPayload,
  IntegrationOutboxJob,
  OutboxJobStatus,
  OutboxJobType,
} from '../interfaces/estate-integration.interface';
import { EstateApiClientService } from './estate-api-client.service';

@Injectable()
export class EstateSyncService {
  private readonly logger = new Logger(EstateSyncService.name);
  private readonly outbox: Map<string, IntegrationOutboxJob> = new Map();
  private readonly syncedCompanies: Map<string, EstateCompanySyncPayload> =
    new Map();
  private readonly syncedMembers: Map<string, EstateMemberSyncPayload> =
    new Map();
  private readonly syncedSites: Map<string, EstateSiteDetailsPayload> =
    new Map();

  constructor(private readonly estateApiClient: EstateApiClientService) {
    this.seedDefaults();
  }

  private seedDefaults(): void {
    const nowIso = new Date().toISOString();

    this.syncedCompanies.set('psc-secureforce-001', {
      pscId: 'psc-secureforce-001',
      legalCompanyName: 'SecureForce Security Services Ltd',
      tradingName: 'SecureForce PSC',
      companyRegistrationNumber: 'RC-1234567',
      nscdcLicenceNumber: 'NSCDC/SEC/2024/9981',
      businessEmail: 'contact@secureforce.ng',
      businessPhone: '+2348012345678',
      verificationStatus: 'VERIFIED',
      eligibleForMultiSite: true,
      isActivated: true,
      isActive: true,
      updatedAt: nowIso,
    });

    this.syncedMembers.set('user-psc-admin-001', {
      pscId: 'psc-secureforce-001',
      memberId: 'user-psc-admin-001',
      email: 'admin@secureforce.ng',
      fullName: 'Adeyemi Balogun',
      phone: '+2348012345678',
      jobTitle: 'Managing Director',
      role: UserRole.PSC_SUPER_ADMIN,
      isSupremeGuard: false,
      isActive: true,
      updatedAt: nowIso,
    });

    this.syncedMembers.set('user-psc-supreme-001', {
      pscId: 'psc-secureforce-001',
      memberId: 'user-psc-supreme-001',
      email: 'supreme.guard@secureforce.ng',
      fullName: 'Commander Musa Danjuma',
      phone: '+2348023456789',
      jobTitle: 'Chief Operations Officer (Supreme Guard)',
      role: UserRole.SUPREME_GUARD,
      isSupremeGuard: true,
      isActive: true,
      updatedAt: nowIso,
    });

    this.syncedSites.set('site-oderasafe-main', {
      siteId: 'site-oderasafe-main',
      pscId: 'psc-secureforce-001',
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
      dispatchInstructions: {
        primaryContactName: 'Captain Aliu (PSC Operations)',
        primaryContactPhone: '+2348031112222',
        notifyEstateAdminImmediately: true,
      },
      siteStatus: 'READY_FOR_DEPLOYMENT',
      updatedAt: nowIso,
    });
  }

  async enqueueCompanySync(company: {
    id: string;
    legalCompanyName: string;
    tradingName?: string;
    companyRegistrationNumber: string;
    nscdcLicenceNumber: string;
    businessEmail: string;
    businessPhone: string;
    verificationStatus: string;
    eligibleForMultiSite: boolean;
    isActivated: boolean;
  }): Promise<IntegrationOutboxJob> {
    const payload: EstateCompanySyncPayload = {
      pscId: company.id,
      legalCompanyName: company.legalCompanyName,
      tradingName: company.tradingName,
      companyRegistrationNumber: company.companyRegistrationNumber,
      nscdcLicenceNumber: company.nscdcLicenceNumber,
      businessEmail: company.businessEmail,
      businessPhone: company.businessPhone,
      verificationStatus: company.verificationStatus,
      eligibleForMultiSite: company.eligibleForMultiSite,
      isActivated: company.isActivated,
      isActive: company.verificationStatus !== 'SUSPENDED',
      updatedAt: new Date().toISOString(),
    };

    this.syncedCompanies.set(company.id, payload);

    const job = this.createJob({
      type: 'COMPANY_SYNC',
      aggregateId: company.id,
      pscId: company.id,
      endpoint: '/psc/integration/companies',
      payload,
    });

    return this.processJob(job.id);
  }

  async enqueueMemberSync(member: {
    id: string;
    pscId: string;
    identityId?: string;
    email: string;
    fullName: string;
    phone: string;
    jobTitle: string;
    role: string;
    isActive: boolean;
  }): Promise<IntegrationOutboxJob> {
    const payload: EstateMemberSyncPayload = {
      pscId: member.pscId,
      memberId: member.id,
      identityId: member.identityId,
      email: member.email.toLowerCase(),
      fullName: member.fullName,
      phone: member.phone,
      jobTitle: member.jobTitle,
      role: member.role,
      isSupremeGuard: member.role === UserRole.SUPREME_GUARD,
      isActive: member.isActive,
      updatedAt: new Date().toISOString(),
    };

    this.syncedMembers.set(member.id, payload);

    const job = this.createJob({
      type: 'MEMBER_SYNC',
      aggregateId: member.id,
      pscId: member.pscId,
      endpoint: '/psc/integration/members',
      payload,
    });

    return this.processJob(job.id);
  }

  async enqueueSiteDetailsSync(site: {
    id: string;
    pscId: string;
    estateId: string;
    contractId: string;
    siteName: string;
    address: string;
    securityPosts: unknown[];
    patrolRequirements?: unknown;
    incidentEscalation?: unknown;
    siteStatus: string;
  }): Promise<IntegrationOutboxJob> {
    const payload: EstateSiteDetailsPayload = {
      siteId: site.id,
      pscId: site.pscId,
      estateId: site.estateId,
      contractId: site.contractId,
      siteName: site.siteName,
      address: site.address,
      securityPosts: (site.securityPosts || []) as Array<
        Record<string, unknown>
      >,
      dispatchInstructions: site.incidentEscalation
        ? (site.incidentEscalation as Record<string, unknown>)
        : undefined,
      siteStatus: site.siteStatus,
      updatedAt: new Date().toISOString(),
    };

    this.syncedSites.set(site.id, payload);

    const job = this.createJob({
      type: 'SITE_DETAILS_SYNC',
      aggregateId: site.id,
      pscId: site.pscId,
      endpoint: '/psc/site-details',
      payload,
    });

    return this.processJob(job.id);
  }

  private createJob(params: {
    type: OutboxJobType;
    aggregateId: string;
    pscId: string;
    endpoint: string;
    payload:
      | EstateCompanySyncPayload
      | EstateMemberSyncPayload
      | EstateSiteDetailsPayload;
  }): IntegrationOutboxJob {
    const now = new Date();
    const id = `outbox-${crypto.randomUUID()}`;
    const job: IntegrationOutboxJob = {
      id,
      type: params.type,
      aggregateId: params.aggregateId,
      pscId: params.pscId,
      idempotencyKey: `${params.type.toLowerCase()}-${params.aggregateId}-${now.getTime()}`,
      endpoint: params.endpoint,
      payload: params.payload,
      status: 'PENDING',
      attempts: 0,
      maxAttempts: 3,
      nextAttemptAt: now,
      createdAt: now,
      updatedAt: now,
    };
    this.outbox.set(id, job);
    return job;
  }

  async processJob(jobId: string): Promise<IntegrationOutboxJob> {
    const job = this.outbox.get(jobId);
    if (!job) {
      throw new Error(`Integration outbox job ${jobId} not found`);
    }

    if (!this.estateApiClient.isRemoteSyncEnabled) {
      job.attempts += 1;
      job.status = 'LOCAL_SIMULATED';
      job.deliveredAt = new Date();
      job.updatedAt = new Date();
      this.outbox.set(job.id, job);
      return job;
    }

    job.status = 'PROCESSING';
    job.attempts += 1;
    job.updatedAt = new Date();

    try {
      if (job.type === 'COMPANY_SYNC') {
        await this.estateApiClient.syncCompany(
          job.payload as EstateCompanySyncPayload,
          job.idempotencyKey,
        );
      } else if (job.type === 'MEMBER_SYNC') {
        await this.estateApiClient.syncMember(
          job.payload as EstateMemberSyncPayload,
          job.idempotencyKey,
        );
      } else if (job.type === 'SITE_DETAILS_SYNC') {
        await this.estateApiClient.syncSiteDetails(
          job.payload as EstateSiteDetailsPayload,
          job.idempotencyKey,
        );
      }

      job.status = 'DELIVERED';
      job.lastError = undefined;
      job.deliveredAt = new Date();
      job.updatedAt = new Date();
    } catch (err) {
      const errorMessage = (err as Error).message;
      job.lastError = errorMessage;
      job.updatedAt = new Date();

      if (job.attempts >= job.maxAttempts) {
        job.status = 'FAILED';
        this.logger.error(
          `Outbox job ${job.id} (${job.type} for ${job.aggregateId}) reached max attempts (${job.maxAttempts}): ${errorMessage}`,
        );
      } else {
        job.status = 'PENDING';
        job.nextAttemptAt = new Date(Date.now() + job.attempts * 30_000);
        this.logger.warn(
          `Outbox job ${job.id} (${job.type} for ${job.aggregateId}) failed attempt ${job.attempts}/${job.maxAttempts}: ${errorMessage}`,
        );
      }
    }

    this.outbox.set(job.id, job);
    return job;
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async drainPendingOutbox(): Promise<{
    processed: number;
    delivered: number;
    failed: number;
  }> {
    const now = new Date();
    const dueJobs = Array.from(this.outbox.values()).filter(
      (job) => job.status === 'PENDING' && job.nextAttemptAt <= now,
    );

    let processed = 0;
    let delivered = 0;
    let failed = 0;

    for (const job of dueJobs) {
      const result = await this.processJob(job.id);
      processed += 1;
      if (result.status === 'DELIVERED' || result.status === 'LOCAL_SIMULATED') {
        delivered += 1;
      } else if (result.status === 'FAILED') {
        failed += 1;
      }
    }

    return { processed, delivered, failed };
  }

  listOutboxJobs(filter?: {
    pscId?: string;
    status?: OutboxJobStatus;
    type?: OutboxJobType;
  }): IntegrationOutboxJob[] {
    let jobs = Array.from(this.outbox.values());
    if (filter?.pscId) {
      jobs = jobs.filter((j) => j.pscId === filter.pscId);
    }
    if (filter?.status) {
      jobs = jobs.filter((j) => j.status === filter.status);
    }
    if (filter?.type) {
      jobs = jobs.filter((j) => j.type === filter.type);
    }
    return jobs.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  listSyncedSiteDetails(
    pscId: string,
    estateId?: string,
  ): EstateSiteDetailsPayload[] {
    let sites = Array.from(this.syncedSites.values()).filter(
      (s) => s.pscId === pscId,
    );
    if (estateId) {
      sites = sites.filter((s) => s.estateId === estateId);
    }
    return sites;
  }

  getSyncedCompany(pscId: string): EstateCompanySyncPayload | undefined {
    return this.syncedCompanies.get(pscId);
  }

  getSyncedMember(memberId: string): EstateMemberSyncPayload | undefined {
    return this.syncedMembers.get(memberId);
  }

  async resyncPscCompany(
    company: Parameters<EstateSyncService['enqueueCompanySync']>[0],
    members: Array<Parameters<EstateSyncService['enqueueMemberSync']>[0]>,
    sites: Array<Parameters<EstateSyncService['enqueueSiteDetailsSync']>[0]>,
  ) {
    const companyJob = await this.enqueueCompanySync(company);
    for (const member of members) {
      await this.enqueueMemberSync(member);
    }
    for (const site of sites) {
      await this.enqueueSiteDetailsSync(site);
    }

    return {
      pscId: company.id,
      companyJob,
      memberJobsCount: members.length,
      siteJobsCount: sites.length,
    };
  }
}
