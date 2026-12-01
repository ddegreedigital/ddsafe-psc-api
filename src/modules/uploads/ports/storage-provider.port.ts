export const STORAGE_PROVIDER_PORT = 'STORAGE_PROVIDER_PORT';

export interface PutObjectParams {
  key: string;
  buffer: Buffer;
  contentType: string;
  originalName: string;
}

export interface StoredObjectResult {
  key: string;
  url: string;
  provider: 'cloudflare-r2' | 'local-fallback';
}

export interface PresignedUploadResult {
  provider: 'cloudflare-r2' | 'local-fallback';
  presigned: boolean;
  method: 'PUT' | 'POST_MULTIPART';
  uploadUrl: string;
  key: string;
  publicUrl: string;
  expiresInSeconds: number;
}

export interface IStorageProviderPort {
  readonly providerName: 'cloudflare-r2' | 'local-fallback';
  readonly isConfigured: boolean;
  putObject(params: PutObjectParams): Promise<StoredObjectResult>;
  getObject(key: string): Promise<{ buffer: Buffer; contentType?: string } | null>;
  createPresignedPutUrl(params: {
    key: string;
    contentType: string;
    expiresInSeconds?: number;
  }): Promise<PresignedUploadResult>;
}
