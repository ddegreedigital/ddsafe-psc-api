import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  IStorageProviderPort,
  PresignedUploadResult,
  PutObjectParams,
  StoredObjectResult,
} from '../ports/storage-provider.port';

@Injectable()
export class R2StorageAdapter implements IStorageProviderPort {
  private readonly logger = new Logger(R2StorageAdapter.name);
  readonly providerName = 'cloudflare-r2' as const;
  private readonly bucket: string;
  private readonly endpoint: string;
  private readonly publicBaseUrl: string;
  private readonly client: S3Client | null;

  constructor(private readonly configService: ConfigService) {
    const accountId =
      this.configService.get<string>('R2_ACCOUNT_ID')?.trim() || '';
    this.bucket =
      this.configService.get<string>('R2_BUCKET_NAME')?.trim() ||
      this.configService.get<string>('STORAGE_S3_BUCKET')?.trim() ||
      '';
    this.endpoint =
      this.configService.get<string>('STORAGE_S3_ENDPOINT')?.trim() ||
      (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '');
    const accessKeyId =
      this.configService.get<string>('R2_ACCESS_KEY_ID')?.trim() ||
      this.configService.get<string>('STORAGE_S3_ACCESS_KEY_ID')?.trim() ||
      '';
    const secretAccessKey =
      this.configService.get<string>('R2_SECRET_ACCESS_KEY')?.trim() ||
      this.configService.get<string>('STORAGE_S3_SECRET_ACCESS_KEY')?.trim() ||
      '';
    const region =
      this.configService.get<string>('STORAGE_S3_REGION')?.trim() || 'auto';

    this.publicBaseUrl = (
      this.configService.get<string>('R2_PUBLIC_BASE_URL')?.trim() ||
      this.configService.get<string>('STORAGE_PUBLIC_BASE_URL')?.trim() ||
      (this.endpoint && this.bucket ? `${this.endpoint}/${this.bucket}` : '')
    ).replace(/\/+$/, '');

    if (this.bucket && this.endpoint && accessKeyId && secretAccessKey) {
      this.client = new S3Client({
        region,
        endpoint: this.endpoint,
        credentials: {
          accessKeyId,
          secretAccessKey,
        },
        forcePathStyle: true,
      });
      this.logger.log(
        `Cloudflare R2 storage adapter active (bucket=${this.bucket}, endpoint=${this.endpoint})`,
      );
    } else {
      this.client = null;
    }
  }

  get isConfigured(): boolean {
    return this.client !== null;
  }

  private buildPublicUrl(key: string): string {
    return `${this.publicBaseUrl}/${key}`;
  }

  async putObject(params: PutObjectParams): Promise<StoredObjectResult> {
    if (!this.client) {
      throw new Error('R2StorageAdapter is not configured');
    }

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: params.key,
        Body: params.buffer,
        ContentType: params.contentType,
        Metadata: {
          originalname: encodeURIComponent(params.originalName),
        },
      }),
    );

    return {
      key: params.key,
      url: this.buildPublicUrl(params.key),
      provider: this.providerName,
    };
  }

  async getObject(
    key: string,
  ): Promise<{ buffer: Buffer; contentType?: string } | null> {
    if (!this.client) return null;
    try {
      const response = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );
      if (!response.Body) return null;
      const bytes = await response.Body.transformToByteArray();
      return {
        buffer: Buffer.from(bytes),
        contentType: response.ContentType,
      };
    } catch {
      return null;
    }
  }

  async createPresignedPutUrl(params: {
    key: string;
    contentType: string;
    expiresInSeconds?: number;
  }): Promise<PresignedUploadResult> {
    if (!this.client) {
      throw new Error('R2StorageAdapter is not configured');
    }
    const expiresInSeconds = params.expiresInSeconds ?? 300;
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: params.key,
      ContentType: params.contentType,
    });
    const uploadUrl = await getSignedUrl(this.client, command, {
      expiresIn: expiresInSeconds,
    });

    return {
      provider: this.providerName,
      presigned: true,
      method: 'PUT',
      uploadUrl,
      key: params.key,
      publicUrl: this.buildPublicUrl(params.key),
      expiresInSeconds,
    };
  }
}
