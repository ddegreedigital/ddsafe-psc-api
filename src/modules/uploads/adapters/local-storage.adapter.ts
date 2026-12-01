import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import {
  IStorageProviderPort,
  PresignedUploadResult,
  PutObjectParams,
  StoredObjectResult,
} from '../ports/storage-provider.port';

@Injectable()
export class LocalStorageAdapter implements IStorageProviderPort {
  readonly providerName = 'local-fallback' as const;
  readonly isConfigured = true;
  private readonly baseDir: string;
  private readonly publicBaseUrl: string;
  private readonly apiPrefix: string;
  private readonly memoryBlobs: Map<
    string,
    { buffer: Buffer; contentType: string }
  > = new Map();

  constructor(private readonly configService: ConfigService) {
    this.baseDir = path.join(os.tmpdir(), 'ddsafe-psc-uploads');
    this.apiPrefix = (
      this.configService.get<string>('API_PREFIX', 'api/v1') || 'api/v1'
    ).replace(/^\/+|\/+$/g, '');
    this.publicBaseUrl = (
      this.configService.get<string>('STORAGE_PUBLIC_BASE_URL')?.trim() || ''
    ).replace(/\/+$/, '');
  }

  private assertSafeKey(key: string): string {
    const cleanKey = path.basename(key);
    if (!/^[a-zA-Z0-9._-]+$/.test(cleanKey) || cleanKey !== key) {
      throw new BadRequestException('Invalid storage key format');
    }
    return cleanKey;
  }

  private buildPublicUrl(key: string): string {
    const rel = `/${this.apiPrefix}/uploads/files/${key}`;
    return this.publicBaseUrl ? `${this.publicBaseUrl}${rel}` : rel;
  }

  async putObject(params: PutObjectParams): Promise<StoredObjectResult> {
    const safeKey = this.assertSafeKey(params.key);
    this.memoryBlobs.set(safeKey, {
      buffer: params.buffer,
      contentType: params.contentType,
    });
    try {
      await fs.mkdir(this.baseDir, { recursive: true });
      await fs.writeFile(path.join(this.baseDir, safeKey), params.buffer);
    } catch {
      // Keep in-memory copy even if tmpdir write is restricted
    }
    return {
      key: safeKey,
      url: this.buildPublicUrl(safeKey),
      provider: this.providerName,
    };
  }

  async getObject(
    key: string,
  ): Promise<{ buffer: Buffer; contentType?: string } | null> {
    const safeKey = this.assertSafeKey(key);
    const inMem = this.memoryBlobs.get(safeKey);
    if (inMem) {
      return inMem;
    }
    try {
      const buffer = await fs.readFile(path.join(this.baseDir, safeKey));
      return { buffer };
    } catch {
      return null;
    }
  }

  async createPresignedPutUrl(params: {
    key: string;
    contentType: string;
    expiresInSeconds?: number;
  }): Promise<PresignedUploadResult> {
    const safeKey = this.assertSafeKey(params.key);
    const uploadRel = `/${this.apiPrefix}/psc/uploads`;
    return {
      provider: this.providerName,
      presigned: false,
      method: 'POST_MULTIPART',
      uploadUrl: this.publicBaseUrl
        ? `${this.publicBaseUrl}${uploadRel}`
        : uploadRel,
      key: safeKey,
      publicUrl: this.buildPublicUrl(safeKey),
      expiresInSeconds: params.expiresInSeconds ?? 300,
    };
  }
}
