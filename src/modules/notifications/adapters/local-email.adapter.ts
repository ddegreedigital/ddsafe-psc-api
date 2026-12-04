import { Injectable, Logger } from '@nestjs/common';
import * as crypto from 'crypto';
import {
  IEmailProviderPort,
  SendEmailParams,
  SendEmailResult,
} from '../ports/email-provider.port';

export interface LocalOutboxEntry extends SendEmailParams {
  messageId: string;
  sentAt: Date;
}

@Injectable()
export class LocalEmailAdapter implements IEmailProviderPort {
  readonly providerName = 'local-fallback' as const;
  readonly isConfigured = true;
  private readonly logger = new Logger(LocalEmailAdapter.name);
  private readonly outbox: LocalOutboxEntry[] = [];

  async send(params: SendEmailParams): Promise<SendEmailResult> {
    const messageId = `local-${crypto.randomUUID()}`;
    this.outbox.push({
      ...params,
      messageId,
      sentAt: new Date(),
    });

    const recipients = Array.isArray(params.to) ? params.to.join(', ') : params.to;
    this.logger.log(
      `[LocalEmailFallback] To: ${recipients} | Subject: "${params.subject}" | Id: ${messageId}`,
    );

    return {
      provider: this.providerName,
      messageId,
      accepted: true,
    };
  }

  getSentEmails(): LocalOutboxEntry[] {
    return [...this.outbox];
  }

  clear(): void {
    this.outbox.length = 0;
  }
}
