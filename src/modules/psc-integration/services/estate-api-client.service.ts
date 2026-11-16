import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import {
  EstateCompanySyncPayload,
  EstateMemberSyncPayload,
  EstateSiteDetailsPayload,
} from '../interfaces/estate-integration.interface';

export interface EstateApiRequestOptions {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH';
  body?: unknown;
  idempotencyKey?: string;
  query?: Record<string, string | undefined>;
}

const RETRYABLE_HTTP_STATUSES = new Set([502, 503, 504]);

@Injectable()
export class EstateApiClientService {
  private readonly logger = new Logger(EstateApiClientService.name);
  private readonly baseUrl: string;
  private readonly apiPrefix: string;
  private readonly clientId?: string;
  private readonly clientSecret?: string;
  private readonly timeoutMs: number;
  private readonly syncEnabled: boolean;

  constructor(private readonly configService: ConfigService) {
    this.baseUrl = this.configService
      .get<string>(
        'ESTATE_API_BASE_URL',
        'https://ddsafe-estate-api.onrender.com',
      )
      .trim()
      .replace(/\/+$/, '');

    const rawPrefix = this.configService
      .get<string>('ESTATE_API_PREFIX', '/_dds8/v1')
      .trim();
    const withLeading = rawPrefix.startsWith('/') ? rawPrefix : `/${rawPrefix}`;
    this.apiPrefix = withLeading.replace(/\/+$/, '');

    this.clientId = this.configService
      .get<string>('ESTATE_API_CLIENT_ID')
      ?.trim();
    this.clientSecret = this.configService
      .get<string>('ESTATE_API_CLIENT_SECRET')
      ?.trim();

    this.timeoutMs = Number(
      this.configService.get<number>('ESTATE_API_TIMEOUT_MS', 15000),
    );

    const rawSyncEnabled = this.configService.get<string>(
      'ESTATE_SYNC_ENABLED',
      'true',
    );
    this.syncEnabled = String(rawSyncEnabled).toLowerCase() !== 'false';
  }

  get hasServiceCredentials(): boolean {
    return Boolean(
      this.clientId &&
        this.clientId.length > 0 &&
        this.clientSecret &&
        this.clientSecret.length > 0,
    );
  }

  get isRemoteSyncEnabled(): boolean {
    return this.syncEnabled && this.hasServiceCredentials;
  }

  getHealthStatus() {
    return {
      configured: this.hasServiceCredentials,
      remoteSyncEnabled: this.isRemoteSyncEnabled,
      baseUrl: this.baseUrl,
      apiPrefix: this.apiPrefix,
    };
  }

  /**
   * Server-to-server Estate API request authenticated with the integration credential.
   * Never attaches user Authorization headers.
   */
  async requestAsService<T>(
    path: string,
    options: EstateApiRequestOptions,
  ): Promise<T> {
    if (!this.hasServiceCredentials) {
      throw new BadGatewayException(
        'Estate API integration credentials (ESTATE_API_CLIENT_ID / ESTATE_API_CLIENT_SECRET) are not configured',
      );
    }

    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-Estate-Integration-Client-Id': this.clientId!,
      'X-Estate-Integration-Client-Secret': this.clientSecret!,
    };

    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (this.isWriteMethod(options.method)) {
      headers['Idempotency-Key'] =
        options.idempotencyKey || `psc-svc-${crypto.randomUUID()}`;
    }

    return this.executeFetch<T>(path, options, headers);
  }

  /**
   * User-scoped Estate API request forwarding the caller's Identity Service Bearer token.
   * Strictly never attaches server-to-server integration credentials.
   */
  async requestAsUser<T>(
    path: string,
    bearerToken: string,
    options: EstateApiRequestOptions,
  ): Promise<T> {
    const raw = (bearerToken || '').trim();
    const cleanToken = raw.toLowerCase().startsWith('bearer ')
      ? raw.slice(7).trim()
      : raw;

    if (!cleanToken) {
      throw new UnauthorizedException(
        'Caller Bearer token is required for user-scoped Estate API requests',
      );
    }

    const headers: Record<string, string> = {
      Accept: 'application/json',
      Authorization: `Bearer ${cleanToken}`,
    };

    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (this.isWriteMethod(options.method)) {
      headers['Idempotency-Key'] =
        options.idempotencyKey || `psc-usr-${crypto.randomUUID()}`;
    }

    return this.executeFetch<T>(path, options, headers);
  }

  async syncCompany(
    payload: EstateCompanySyncPayload,
    idempotencyKey?: string,
  ): Promise<unknown> {
    return this.requestAsService('/psc/integration/companies', {
      method: 'POST',
      body: payload,
      idempotencyKey,
    });
  }

  async syncMember(
    payload: EstateMemberSyncPayload,
    idempotencyKey?: string,
  ): Promise<unknown> {
    return this.requestAsService('/psc/integration/members', {
      method: 'POST',
      body: payload,
      idempotencyKey,
    });
  }

  async syncSiteDetails(
    payload: EstateSiteDetailsPayload,
    idempotencyKey?: string,
  ): Promise<unknown> {
    return this.requestAsService('/psc/site-details', {
      method: 'POST',
      body: payload,
      idempotencyKey,
    });
  }

  async fetchAccessGrantsAsService(
    pscId: string,
    estateId?: string,
  ): Promise<unknown> {
    return this.requestAsService('/psc/access-grants', {
      method: 'GET',
      query: { pscId, estateId },
    });
  }

  async submitAccessRequestAsUser(
    bearerToken: string,
    body: Record<string, unknown>,
    idempotencyKey?: string,
  ): Promise<unknown> {
    return this.requestAsUser('/psc/sos/access-requests', bearerToken, {
      method: 'POST',
      body,
      idempotencyKey,
    });
  }

  async fetchSosInboxAsUser(
    bearerToken: string,
    status?: string,
  ): Promise<unknown> {
    return this.requestAsUser('/psc/sos/inbox', bearerToken, {
      method: 'GET',
      query: status ? { status } : undefined,
    });
  }

  async acknowledgeSosInboxItemAsUser(
    bearerToken: string,
    itemId: string,
    body?: { note?: string },
    idempotencyKey?: string,
  ): Promise<unknown> {
    return this.requestAsUser(
      `/psc/sos/inbox/${encodeURIComponent(itemId)}/acknowledge`,
      bearerToken,
      {
        method: 'POST',
        body: body ?? {},
        idempotencyKey,
      },
    );
  }

  async dispatchSosInboxItemAsUser(
    bearerToken: string,
    itemId: string,
    body?: { note?: string },
    idempotencyKey?: string,
  ): Promise<unknown> {
    return this.requestAsUser(
      `/psc/sos/inbox/${encodeURIComponent(itemId)}/dispatch`,
      bearerToken,
      {
        method: 'POST',
        body: body ?? {},
        idempotencyKey,
      },
    );
  }

  private isWriteMethod(method: EstateApiRequestOptions['method']): boolean {
    return method === 'POST' || method === 'PUT' || method === 'PATCH';
  }

  private buildUrl(
    path: string,
    query?: Record<string, string | undefined>,
  ): string {
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    const url = new URL(`${this.baseUrl}${this.apiPrefix}${cleanPath}`);
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined && value !== '') {
          url.searchParams.set(key, value);
        }
      }
    }
    return url.toString();
  }

  private async executeFetch<T>(
    path: string,
    options: EstateApiRequestOptions,
    headers: Record<string, string>,
  ): Promise<T> {
    const url = this.buildUrl(path, options.query);
    const maxAttempts = 3;
    let lastNetworkError: Error | undefined;
    let response: Response | undefined;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        response = await fetch(url, {
          method: options.method,
          headers,
          body:
            options.body !== undefined
              ? JSON.stringify(options.body)
              : undefined,
          signal: AbortSignal.timeout(this.timeoutMs),
        });

        if (RETRYABLE_HTTP_STATUSES.has(response.status) && attempt < maxAttempts) {
          this.logger.warn(
            `Estate API ${options.method} ${path} returned HTTP ${response.status}; retrying (attempt ${attempt}/${maxAttempts})`,
          );
          await this.sleep(100 * attempt);
          continue;
        }
        break;
      } catch (err) {
        lastNetworkError = err as Error;
        if (attempt < maxAttempts) {
          this.logger.warn(
            `Estate API ${options.method} ${path} network failure (${lastNetworkError.message}); retrying (attempt ${attempt}/${maxAttempts})`,
          );
          await this.sleep(100 * attempt);
          continue;
        }
        throw new BadGatewayException(
          `Unable to reach DDSafe Estate API at ${url}: ${lastNetworkError.message}`,
        );
      }
    }

    if (!response) {
      throw new BadGatewayException(
        `Unable to reach DDSafe Estate API at ${url}: ${lastNetworkError?.message || 'Unknown error'}`,
      );
    }

    if (!response.ok) {
      await this.throwMappedError(response, path);
    }

    const rawText = await response.text();
    if (!rawText || !rawText.trim()) {
      return {} as T;
    }

    try {
      return JSON.parse(rawText) as T;
    } catch {
      return rawText as unknown as T;
    }
  }

  private async throwMappedError(
    response: Response,
    path: string,
  ): Promise<never> {
    let errorBody: { message?: string; error?: string } = {};
    try {
      const text = await response.text();
      if (text) {
        errorBody = JSON.parse(text) as { message?: string; error?: string };
      }
    } catch {
      // Ignore non-JSON error body
    }

    const message =
      errorBody.message ||
      errorBody.error ||
      `Estate API request to ${path} failed with status ${response.status}`;

    switch (response.status) {
      case 400:
        throw new BadRequestException(message);
      case 401:
      case 403:
        throw new ForbiddenException(message);
      case 404:
        throw new NotFoundException(message);
      default:
        if (response.status >= 400 && response.status < 500) {
          throw new HttpException(message, response.status);
        }
        throw new BadGatewayException(message);
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
