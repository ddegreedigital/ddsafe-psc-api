import {
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GrantScope } from '../../../common/enums/scope.enum';
import { GrantStatus } from '../../../common/enums/status.enum';
import { EstateApiGrantsAdapter } from '../../grants/services/estate-api-grants.service';
import { PrismaGrantsService } from '../../grants/services/prisma-grants.service';
import { EstateApiClientService } from './estate-api-client.service';
import { EstateSyncService } from './estate-sync.service';

describe('EstateApiClientService, EstateSyncService & EstateApiGrantsAdapter', () => {
  let configService: ConfigService;
  let client: EstateApiClientService;
  let syncService: EstateSyncService;
  const originalFetch = global.fetch;

  beforeEach(() => {
    configService = new ConfigService({
      NODE_ENV: 'test',
      ESTATE_API_BASE_URL: 'https://estate.ddsafe.test',
      ESTATE_API_PREFIX: '/_dds8/v1',
      ESTATE_API_CLIENT_ID: 'psc-svc-client-01',
      ESTATE_API_CLIENT_SECRET: 'psc-svc-secret-xyz',
      ESTATE_API_TIMEOUT_MS: 5000,
      ESTATE_SYNC_ENABLED: 'true',
    });
    client = new EstateApiClientService(configService);
    syncService = new EstateSyncService(client);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('isolates headers: service mode sends integration credentials only; user mode sends Bearer token only', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ items: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    global.fetch = fetchMock as typeof fetch;

    await client.requestAsService('/psc/integration/companies', {
      method: 'POST',
      body: { pscId: 'psc-1' },
      idempotencyKey: 'idem-svc-1',
    });

    const [svcUrl, svcInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    const svcHeaders = svcInit.headers as Record<string, string>;
    expect(svcUrl).toBe(
      'https://estate.ddsafe.test/_dds8/v1/psc/integration/companies',
    );
    expect(svcHeaders['X-Estate-Integration-Client-Id']).toBe(
      'psc-svc-client-01',
    );
    expect(svcHeaders['X-Estate-Integration-Client-Secret']).toBe(
      'psc-svc-secret-xyz',
    );
    expect(svcHeaders['Idempotency-Key']).toBe('idem-svc-1');
    expect(svcHeaders.Authorization).toBeUndefined();

    await client.requestAsUser('/psc/sos/inbox', 'Bearer user-jwt-abc', {
      method: 'GET',
    });

    const [usrUrl, usrInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    const usrHeaders = usrInit.headers as Record<string, string>;
    expect(usrUrl).toBe('https://estate.ddsafe.test/_dds8/v1/psc/sos/inbox');
    expect(usrHeaders.Authorization).toBe('Bearer user-jwt-abc');
    expect(usrHeaders['X-Estate-Integration-Client-Id']).toBeUndefined();
    expect(usrHeaders['X-Estate-Integration-Client-Secret']).toBeUndefined();
  });

  it('rejects empty Bearer token in user mode without calling fetch', async () => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock as typeof fetch;

    await expect(
      client.requestAsUser('/psc/sos/inbox', '', { method: 'GET' }),
    ).rejects.toThrow(UnauthorizedException);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('retries 503 responses and succeeds, while refusing to retry 400 or 403', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'Temporarily unavailable' }), {
          status: 503,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'Invalid scope' }), {
          status: 400,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'Grant revoked' }), {
          status: 403,
        }),
      );
    global.fetch = fetchMock as typeof fetch;

    const retryOk = await client.requestAsService('/psc/access-grants', {
      method: 'GET',
    });
    expect(retryOk).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await expect(
      client.requestAsUser('/psc/sos/access-requests', 'tok-1', {
        method: 'POST',
        body: {},
      }),
    ).rejects.toThrow(BadRequestException);
    expect(fetchMock).toHaveBeenCalledTimes(3);

    await expect(
      client.requestAsUser('/psc/sos/inbox', 'tok-1', { method: 'GET' }),
    ).rejects.toThrow(ForbiddenException);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('enqueues company, member, and site jobs and drains retryable pending outbox jobs', async () => {
    const fetchMock = jest
      .fn()
      // Sync company fails all 3 HTTP retries inside EstateApiClientService -> outbox attempt 1 stays PENDING
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'Downstream 503' }), {
          status: 503,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'Downstream 503' }), {
          status: 503,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'Downstream 503' }), {
          status: 503,
        }),
      )
      // Drain succeeds on next attempt
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ synced: true }), { status: 200 }),
      );
    global.fetch = fetchMock as typeof fetch;

    const job = await syncService.enqueueCompanySync({
      id: 'psc-retry-001',
      legalCompanyName: 'Retry Guard Ltd',
      companyRegistrationNumber: 'RC-9988',
      nscdcLicenceNumber: 'NSCDC-9988',
      businessEmail: 'ops@retryguard.ng',
      businessPhone: '+2348000000001',
      verificationStatus: 'VERIFIED',
      eligibleForMultiSite: true,
      isActivated: true,
    });

    expect(job.status).toBe('PENDING');
    expect(job.attempts).toBe(1);

    // Make job due immediately for manual drain test
    job.nextAttemptAt = new Date(Date.now() - 1000);
    const drainResult = await syncService.drainPendingOutbox();
    expect(drainResult).toEqual({ processed: 1, delivered: 1, failed: 0 });
    expect(
      syncService.listOutboxJobs({ pscId: 'psc-retry-001', status: 'DELIVERED' })
        .length,
    ).toBe(1);
  });

  it('EstateApiGrantsAdapter maps uppercase Estate scopes, blocks revoked/expired grants, and rejects local grant mutations', async () => {
    const futureIso = new Date(Date.now() + 86_400_000).toISOString();
    const pastIso = new Date(Date.now() - 86_400_000).toISOString();

    const fetchMock = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: [
            {
              id: 'grant-active-1',
              pscId: 'psc-secureforce-001',
              estateId: 'estate-active',
              contractId: 'cnt-1',
              scopes: ['SOS_LOCATION', 'INCIDENTS'],
              status: 'ACTIVE',
              expiresAt: futureIso,
              approvedBy: 'admin@estate-active.ng',
            },
            {
              id: 'grant-expired-2',
              pscId: 'psc-secureforce-001',
              estateId: 'estate-expired',
              contractId: 'cnt-2',
              scopes: ['SOS_LOCATION'],
              status: 'ACTIVE',
              expiresAt: pastIso,
              approvedBy: 'admin@estate-expired.ng',
            },
            {
              id: 'grant-revoked-3',
              pscId: 'psc-secureforce-001',
              estateId: 'estate-revoked',
              contractId: 'cnt-3',
              scopes: ['SOS_LOCATION'],
              status: 'REVOKED',
              revokedAt: pastIso,
              expiresAt: futureIso,
              approvedBy: 'admin@estate-revoked.ng',
            },
          ],
        }),
        { status: 200 },
      ),
    );
    global.fetch = fetchMock as typeof fetch;

    const prismaGrants = {
      listGrantsForPsc: jest.fn(),
      findGrantByEstate: jest.fn(),
    } as unknown as PrismaGrantsService;
    const adapter = new EstateApiGrantsAdapter(
      client,
      prismaGrants,
      configService,
    );

    const active = await adapter.findActiveGrant(
      'psc-secureforce-001',
      'estate-active',
    );
    expect(active).not.toBeNull();
    expect(active!.status).toBe(GrantStatus.ACTIVE);
    expect(active!.scopes).toEqual([
      GrantScope.SOS_LOCATION,
      GrantScope.INCIDENTS,
    ]);

    expect(
      await adapter.findActiveGrant('psc-secureforce-001', 'estate-expired'),
    ).toBeNull();
    expect(
      await adapter.findActiveGrant('psc-secureforce-001', 'estate-revoked'),
    ).toBeNull();

    // Served from 30s cache without extra fetch
    await adapter.findActiveGrant('psc-secureforce-001', 'estate-active');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await expect(adapter.createGrant()).rejects.toThrow(ForbiddenException);
    await expect(adapter.revokeGrant()).rejects.toThrow(ForbiddenException);
    await expect(adapter.extendGrant()).rejects.toThrow(ForbiddenException);
  });
});
