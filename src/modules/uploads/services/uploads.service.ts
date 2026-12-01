import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import * as crypto from 'crypto';
import * as path from 'path';
import { PrismaService } from '../../../common/prisma/prisma.service';
import {
  ALLOWED_UPLOAD_MIME_TYPES,
  MAX_UPLOAD_SIZE_BYTES,
  PresignUploadDto,
  UploadCategory,
} from '../dto/upload-file.dto';
import {
  IStorageProviderPort,
  STORAGE_PROVIDER_PORT,
} from '../ports/storage-provider.port';

export interface UploadedMediaRecord {
  id: string;
  pscId?: string;
  uploadedByUserId?: string;
  category: UploadCategory;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
  key: string;
  url: string;
  sha256Hash: string;
  provider: 'cloudflare-r2' | 'local-fallback';
  createdAt: Date;
}

const MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

@Injectable()
export class UploadsService {
  private readonly assets: Map<string, UploadedMediaRecord> = new Map();

  constructor(
    @Inject(STORAGE_PROVIDER_PORT)
    private readonly storageProvider: IStorageProviderPort,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  /**
   * Validates MIME allowlist, file size (<= 10 MB), and file magic bytes
   * to block spoofed extensions or disguised scripts/executables.
   */
  validateFileMagicAndMime(
    buffer: Buffer | undefined,
    mimeType: string | undefined,
    sizeBytes?: number,
  ): string {
    if (!buffer || buffer.length === 0) {
      throw new BadRequestException('Uploaded file is empty');
    }

    const effectiveSize = sizeBytes ?? buffer.length;
    if (effectiveSize > MAX_UPLOAD_SIZE_BYTES) {
      throw new BadRequestException(
        `File size exceeds maximum limit of ${MAX_UPLOAD_SIZE_BYTES / (1024 * 1024)} MB`,
      );
    }

    const normalizedMime = (mimeType || '').toLowerCase().trim();
    if (
      !(ALLOWED_UPLOAD_MIME_TYPES as readonly string[]).includes(normalizedMime)
    ) {
      throw new BadRequestException(
        `Unsupported MIME type "${mimeType}". Allowed: ${ALLOWED_UPLOAD_MIME_TYPES.join(', ')}`,
      );
    }

    const matchesMagicBytes = this.hasValidMagicBytes(buffer, normalizedMime);
    if (!matchesMagicBytes) {
      throw new BadRequestException(
        `File signature (magic bytes) does not match declared MIME type "${normalizedMime}"`,
      );
    }

    return normalizedMime;
  }

  private hasValidMagicBytes(buffer: Buffer, mimeType: string): boolean {
    switch (mimeType) {
      case 'image/jpeg':
        return (
          buffer.length >= 3 &&
          buffer[0] === 0xff &&
          buffer[1] === 0xd8 &&
          buffer[2] === 0xff
        );
      case 'image/png':
        return (
          buffer.length >= 8 &&
          buffer[0] === 0x89 &&
          buffer[1] === 0x50 &&
          buffer[2] === 0x4e &&
          buffer[3] === 0x47 &&
          buffer[4] === 0x0d &&
          buffer[5] === 0x0a &&
          buffer[6] === 0x1a &&
          buffer[7] === 0x0a
        );
      case 'image/webp':
        return (
          buffer.length >= 12 &&
          buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
          buffer.subarray(8, 12).toString('ascii') === 'WEBP'
        );
      case 'application/pdf':
        return (
          buffer.length >= 5 &&
          buffer.subarray(0, 5).toString('ascii') === '%PDF-'
        );
      default:
        return false;
    }
  }

  private buildStorageKey(
    category: UploadCategory,
    mimeType: string,
    originalName?: string,
  ): string {
    const ext =
      MIME_EXTENSIONS[mimeType] ||
      path.extname(originalName || '').replace(/^\./, '').toLowerCase() ||
      'bin';
    const prefix = category.toLowerCase().replace(/[^a-z0-9_-]/g, '-');
    return `${prefix}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  }

  async uploadSingle(params: {
    file: Express.Multer.File;
    category?: UploadCategory;
    pscId?: string;
    uploadedByUserId?: string;
  }): Promise<UploadedMediaRecord> {
    if (!params.file) {
      throw new BadRequestException('Multipart form field "file" is required');
    }

    const category = params.category || UploadCategory.GENERAL;
    const validMime = this.validateFileMagicAndMime(
      params.file.buffer,
      params.file.mimetype,
      params.file.size,
    );

    const sha256Hash = crypto
      .createHash('sha256')
      .update(params.file.buffer)
      .digest('hex');
    const storageKey = this.buildStorageKey(
      category,
      validMime,
      params.file.originalname,
    );

    const stored = await this.storageProvider.putObject({
      key: storageKey,
      buffer: params.file.buffer,
      contentType: validMime,
      originalName: params.file.originalname,
    });

    const id = `media-${crypto.randomUUID().slice(0, 12)}`;
    const record: UploadedMediaRecord = {
      id,
      pscId: params.pscId,
      uploadedByUserId: params.uploadedByUserId,
      category,
      originalName: params.file.originalname,
      mimeType: validMime,
      sizeBytes: params.file.size ?? params.file.buffer.length,
      storageKey: stored.key,
      key: stored.key,
      url: stored.url,
      sha256Hash,
      provider: stored.provider,
      createdAt: new Date(),
    };

    this.assets.set(stored.key, record);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscMediaAsset.create({
          data: {
            id: record.id,
            pscId: record.pscId ?? null,
            uploadedByUserId: record.uploadedByUserId ?? null,
            category: record.category,
            originalName: record.originalName,
            mimeType: record.mimeType,
            sizeBytes: record.sizeBytes,
            storageKey: record.storageKey,
            url: record.url,
            sha256Hash: record.sha256Hash,
          },
        });
      } catch {
        // Keep in-memory fallback
      }
    }

    return record;
  }

  async uploadBatch(params: {
    files: Express.Multer.File[];
    category?: UploadCategory;
    pscId?: string;
    uploadedByUserId?: string;
  }): Promise<{ files: UploadedMediaRecord[]; urls: string[] }> {
    if (!params.files || params.files.length === 0) {
      throw new BadRequestException('At least one file is required in "files"');
    }
    if (params.files.length > 10) {
      throw new BadRequestException('Maximum 10 files allowed per batch');
    }

    const uploaded: UploadedMediaRecord[] = [];
    for (const file of params.files) {
      const record = await this.uploadSingle({
        file,
        category: params.category,
        pscId: params.pscId,
        uploadedByUserId: params.uploadedByUserId,
      });
      uploaded.push(record);
    }

    return {
      files: uploaded,
      urls: uploaded.map((u) => u.url),
    };
  }

  async createPresignedUpload(dto: PresignUploadDto) {
    const normalizedMime = dto.mimeType.toLowerCase().trim();
    if (
      !(ALLOWED_UPLOAD_MIME_TYPES as readonly string[]).includes(normalizedMime)
    ) {
      throw new BadRequestException(
        `Unsupported MIME type "${dto.mimeType}". Allowed: ${ALLOWED_UPLOAD_MIME_TYPES.join(', ')}`,
      );
    }
    const category = dto.category || UploadCategory.GENERAL;
    const key = this.buildStorageKey(category, normalizedMime, dto.filename);
    return this.storageProvider.createPresignedPutUrl({
      key,
      contentType: normalizedMime,
      expiresInSeconds: 300,
    });
  }

  async getStoredFile(key: string): Promise<{
    buffer: Buffer;
    contentType: string;
    originalName: string;
  }> {
    if (!/^[a-zA-Z0-9._-]+$/.test(key)) {
      throw new BadRequestException('Invalid file key');
    }

    const assetMeta = this.assets.get(key);
    let dbMeta: { mimeType: string; originalName: string } | null = null;
    if (!assetMeta && this.prisma?.isDbConnected) {
      dbMeta = await this.prisma.pscMediaAsset
        .findUnique({ where: { storageKey: key } })
        .catch(() => null);
    }

    const obj = await this.storageProvider.getObject(key);
    if (!obj) {
      throw new NotFoundException(`Uploaded file ${key} not found`);
    }

    return {
      buffer: obj.buffer,
      contentType:
        assetMeta?.mimeType ||
        dbMeta?.mimeType ||
        obj.contentType ||
        'application/octet-stream',
      originalName: assetMeta?.originalName || dbMeta?.originalName || key,
    };
  }
}
