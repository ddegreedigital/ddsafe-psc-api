import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Res,
  UnauthorizedException,
  UploadedFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import {
  CurrentUser,
  CurrentUserPayload,
} from '../../../common/decorators/current-user.decorator';
import { Public, RequireAuth } from '../../../common/decorators/public.decorator';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { AuthService } from '../../auth/services/auth.service';
import { IdentityClientService } from '../../auth/services/identity-client.service';
import {
  MAX_UPLOAD_SIZE_BYTES,
  PresignUploadDto,
  UploadCategory,
  UploadMetadataDto,
} from '../dto/upload-file.dto';
import { UploadsService } from '../services/uploads.service';

const PUBLIC_REGISTRATION_CATEGORIES = new Set<UploadCategory>([
  UploadCategory.LOGO,
  UploadCategory.COMPLIANCE_DOC,
]);

@ApiTags('File Uploads & Media Assets (Cloudflare R2)')
@Controller()
export class UploadsController {
  constructor(
    private readonly uploadsService: UploadsService,
    private readonly identityClient: IdentityClientService,
    private readonly authService: AuthService,
  ) {}

  private async resolveOptionalOrRequiredUploader(
    authHeader: string | undefined,
    category: UploadCategory,
  ): Promise<CurrentUserPayload | undefined> {
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim();
      const payload = await this.identityClient.verifyToken(
        token,
        'access',
        this.identityClient.allowedGuardAudiences,
      );
      await this.authService.assertTokenNotRevoked(token, payload);
      return this.authService.resolvePrincipalFromPayload(payload);
    }

    if (!PUBLIC_REGISTRATION_CATEGORIES.has(category)) {
      throw new UnauthorizedException(
        'Authorization Bearer token is required for this upload category',
      );
    }
    return undefined;
  }

  private async handleSingleUpload(
    file: Express.Multer.File,
    dto: UploadMetadataDto,
    authHeader: string | undefined,
  ) {
    const category = dto?.category || UploadCategory.GENERAL;
    const user = await this.resolveOptionalOrRequiredUploader(
      authHeader,
      category,
    );
    const result = await this.uploadsService.uploadSingle({
      file,
      category,
      pscId: user?.pscId,
      uploadedByUserId: user?.id,
    });
    return new ApiResponseDto(result, 'File uploaded successfully');
  }

  @Public()
  @Post('psc/uploads')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_UPLOAD_SIZE_BYTES },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Upload single document or photo (PSC)',
    description:
      'Accepts multipart/form-data (file, category). Enforces MIME allowlist and file magic-byte validation. LOGO and COMPLIANCE_DOC categories support pre-auth registration uploads; all other categories require Bearer auth.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' },
        category: {
          type: 'string',
          enum: Object.values(UploadCategory),
          default: UploadCategory.GENERAL,
        },
      },
    },
  })
  async uploadPscSingle(
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: UploadMetadataDto,
    @Headers('authorization') authHeader?: string,
  ) {
    return this.handleSingleUpload(file, dto, authHeader);
  }

  @Public()
  @Post('uploads')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_UPLOAD_SIZE_BYTES },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Upload single document or photo' })
  async uploadSingle(
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: UploadMetadataDto,
    @Headers('authorization') authHeader?: string,
  ) {
    return this.handleSingleUpload(file, dto, authHeader);
  }

  @RequireAuth()
  @ApiBearerAuth()
  @Post('psc/uploads/batch')
  @UseInterceptors(
    FilesInterceptor('files', 10, {
      limits: { fileSize: MAX_UPLOAD_SIZE_BYTES },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Upload up to 10 evidence photos/documents in one batch (PSC)',
  })
  async uploadPscBatch(
    @UploadedFiles() files: Express.Multer.File[],
    @Body() dto: UploadMetadataDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const result = await this.uploadsService.uploadBatch({
      files,
      category: dto?.category || UploadCategory.GENERAL,
      pscId: user?.pscId,
      uploadedByUserId: user?.id,
    });
    return new ApiResponseDto(result, 'Batch files uploaded successfully');
  }

  @RequireAuth()
  @ApiBearerAuth()
  @Post('uploads/batch')
  @UseInterceptors(
    FilesInterceptor('files', 10, {
      limits: { fileSize: MAX_UPLOAD_SIZE_BYTES },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Upload up to 10 evidence photos/documents in one batch',
  })
  async uploadBatch(
    @UploadedFiles() files: Express.Multer.File[],
    @Body() dto: UploadMetadataDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const result = await this.uploadsService.uploadBatch({
      files,
      category: dto?.category || UploadCategory.GENERAL,
      pscId: user?.pscId,
      uploadedByUserId: user?.id,
    });
    return new ApiResponseDto(result, 'Batch files uploaded successfully');
  }

  @RequireAuth()
  @ApiBearerAuth()
  @Post('psc/uploads/presign')
  @ApiOperation({
    summary: 'Generate presigned PUT URL for direct Cloudflare R2 upload',
  })
  async presignUpload(@Body() dto: PresignUploadDto) {
    const result = await this.uploadsService.createPresignedUpload(dto);
    return new ApiResponseDto(result, 'Presigned upload target generated');
  }

  @Public()
  @Get('uploads/files/:key')
  @ApiOperation({ summary: 'Retrieve locally stored media asset (dev/staging fallback)' })
  async serveLocalFile(@Param('key') key: string, @Res() res: Response) {
    const file = await this.uploadsService.getStoredFile(key);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${file.originalName.replace(/"/g, '')}"`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(file.buffer);
  }

  @Public()
  @Get('psc/uploads/files/:key')
  @ApiOperation({ summary: 'Retrieve locally stored PSC media asset (dev/staging fallback)' })
  async servePscLocalFile(@Param('key') key: string, @Res() res: Response) {
    return this.serveLocalFile(key, res);
  }
}
