import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { PrismaService } from '../../../common/prisma/prisma.service';
import {
  EMAIL_PROVIDER_PORT,
  EmailTag,
  IEmailProviderPort,
} from '../ports/email-provider.port';
import { EmailTemplateKey, RenderedEmailTemplate } from '../templates/email-templates';

export interface EmailLogRecord {
  id: string;
  pscId?: string;
  recipientEmail: string;
  templateKey: EmailTemplateKey;
  subject: string;
  provider: string;
  providerMessageId?: string;
  idempotencyKey?: string;
  status: 'QUEUED' | 'SENT' | 'FAILED';
  errorMessage?: string;
  attempts: number;
  metadata?: Record<string, any>;
  sentAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface SendTemplatedEmailInput {
  pscId?: string;
  to: string;
  templateKey: EmailTemplateKey;
  rendered: RenderedEmailTemplate;
  idempotencyKey?: string;
  metadata?: Record<string, any>;
  tags?: EmailTag[];
  throwOnError?: boolean;
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly memoryLogs = new Map<string, EmailLogRecord>();
  private readonly sentIdempotencyKeys = new Set<string>();

  constructor(
    @Inject(EMAIL_PROVIDER_PORT)
    private readonly provider: IEmailProviderPort,
    private readonly configService: ConfigService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  getFromHeader(): string {
    const fromName =
      this.configService.get<string>('EMAIL_FROM_NAME')?.trim() || 'DDSafe PSC';
    const fromEmail =
      this.configService.get<string>('EMAIL_FROM_ADDRESS')?.trim() ||
      'noreply@ddsafe.ng';
    return `${fromName} <${fromEmail}>`;
  }

  getReplyTo(): string | undefined {
    const replyTo = this.configService.get<string>('EMAIL_REPLY_TO')?.trim();
    return replyTo || undefined;
  }

  getFrontendUrl(): string {
    return (
      this.configService.get<string>('EMAIL_FRONTEND_URL')?.trim() ||
      'https://psc.ddsafe.ng'
    );
  }

  async sendTemplatedEmail(
    input: SendTemplatedEmailInput,
  ): Promise<EmailLogRecord | null> {
    const recipient = input.to.trim().toLowerCase();
    if (!recipient) {
      this.logger.warn(
        `Skipping email (${input.templateKey}): empty recipient address`,
      );
      return null;
    }

    if (input.idempotencyKey) {
      if (this.sentIdempotencyKeys.has(input.idempotencyKey)) {
        const existing = Array.from(this.memoryLogs.values()).find(
          (l) => l.idempotencyKey === input.idempotencyKey,
        );
        return existing ?? null;
      }
      if (this.prisma?.isDbConnected) {
        const existingDb = await (this.prisma as any).pscEmailLog
          .findUnique({ where: { idempotencyKey: input.idempotencyKey } })
          .catch(() => null);
        if (existingDb && existingDb.status === 'SENT') {
          return this.mapDbLog(existingDb);
        }
      }
    }

    const now = new Date();
    const id = crypto.randomUUID();
    const logRecord: EmailLogRecord = {
      id,
      pscId: input.pscId,
      recipientEmail: recipient,
      templateKey: input.templateKey,
      subject: input.rendered.subject,
      provider: this.provider.providerName,
      idempotencyKey: input.idempotencyKey,
      status: 'QUEUED',
      attempts: 1,
      metadata: input.metadata,
      createdAt: now,
      updatedAt: now,
    };

    try {
      const result = await this.provider.send({
        to: recipient,
        from: this.getFromHeader(),
        replyTo: this.getReplyTo(),
        subject: input.rendered.subject,
        html: input.rendered.html,
        text: input.rendered.text,
        idempotencyKey: input.idempotencyKey,
        tags: input.tags,
      });

      logRecord.status = 'SENT';
      logRecord.provider = result.provider;
      logRecord.providerMessageId = result.messageId;
      logRecord.sentAt = new Date();
      logRecord.updatedAt = logRecord.sentAt;

      if (input.idempotencyKey) {
        this.sentIdempotencyKeys.add(input.idempotencyKey);
      }
    } catch (err: any) {
      logRecord.status = 'FAILED';
      logRecord.errorMessage = err?.message || 'Unknown email delivery failure';
      logRecord.updatedAt = new Date();
      this.logger.error(
        `Failed to send ${input.templateKey} to ${recipient}: ${logRecord.errorMessage}`,
      );
      await this.persistLog(logRecord);
      if (input.throwOnError) {
        throw err;
      }
      return logRecord;
    }

    await this.persistLog(logRecord);
    return logRecord;
  }

  async listLogs(pscId: string, limit = 50): Promise<EmailLogRecord[]> {
    if (this.prisma?.isDbConnected) {
      const rows = await (this.prisma as any).pscEmailLog.findMany({
        where: { pscId },
        orderBy: { createdAt: 'desc' },
        take: limit,
      });
      return rows.map((r: any) => this.mapDbLog(r));
    }

    return Array.from(this.memoryLogs.values())
      .filter((l) => l.pscId === pscId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit);
  }

  private async persistLog(record: EmailLogRecord): Promise<void> {
    this.memoryLogs.set(record.id, record);

    if (this.prisma?.isDbConnected) {
      try {
        await (this.prisma as any).pscEmailLog.upsert({
          where: record.idempotencyKey
            ? { idempotencyKey: record.idempotencyKey }
            : { id: record.id },
          create: {
            id: record.id,
            pscId: record.pscId ?? null,
            recipientEmail: record.recipientEmail,
            templateKey: record.templateKey,
            subject: record.subject,
            provider: record.provider,
            providerMessageId: record.providerMessageId ?? null,
            idempotencyKey: record.idempotencyKey ?? null,
            status: record.status,
            errorMessage: record.errorMessage ?? null,
            attempts: record.attempts,
            metadata: record.metadata ?? undefined,
            sentAt: record.sentAt ?? null,
          },
          update: {
            provider: record.provider,
            providerMessageId: record.providerMessageId ?? null,
            status: record.status,
            errorMessage: record.errorMessage ?? null,
            attempts: { increment: 1 },
            sentAt: record.sentAt ?? null,
          },
        });
      } catch (err: any) {
        this.logger.warn(`Could not persist PscEmailLog: ${err?.message}`);
      }
    }
  }

  private mapDbLog(row: any): EmailLogRecord {
    return {
      id: row.id,
      pscId: row.pscId ?? undefined,
      recipientEmail: row.recipientEmail,
      templateKey: row.templateKey,
      subject: row.subject,
      provider: row.provider,
      providerMessageId: row.providerMessageId ?? undefined,
      idempotencyKey: row.idempotencyKey ?? undefined,
      status: row.status,
      errorMessage: row.errorMessage ?? undefined,
      attempts: row.attempts,
      metadata: row.metadata ?? undefined,
      sentAt: row.sentAt ?? undefined,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
