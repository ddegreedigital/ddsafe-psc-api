import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';
import {
  IEmailProviderPort,
  SendEmailParams,
  SendEmailResult,
} from '../ports/email-provider.port';

@Injectable()
export class ResendEmailAdapter implements IEmailProviderPort {
  readonly providerName = 'resend' as const;
  readonly isConfigured: boolean;
  private readonly logger = new Logger(ResendEmailAdapter.name);
  private readonly client: Resend | null = null;

  constructor(private readonly configService: ConfigService) {
    const apiKey = this.configService.get<string>('RESEND_API_KEY')?.trim();
    const provider =
      this.configService.get<string>('EMAIL_PROVIDER')?.trim().toLowerCase() || '';
    const isProd = this.configService.get<string>('NODE_ENV') === 'production';
    const isMockKey = !apiKey || apiKey.startsWith('re_mock') || apiKey.startsWith('mock_');

    if (isProd && provider === 'resend' && isMockKey) {
      throw new Error(
        'RESEND_API_KEY must be configured with a non-mock key when EMAIL_PROVIDER=resend in production.',
      );
    }

    this.isConfigured = Boolean(apiKey && !isMockKey);
    if (this.isConfigured && apiKey) {
      this.client = new Resend(apiKey);
      this.logger.log('ResendEmailAdapter initialized');
    }
  }

  async send(params: SendEmailParams): Promise<SendEmailResult> {
    if (!this.client || !this.isConfigured) {
      throw new Error('ResendEmailAdapter is not configured with a valid RESEND_API_KEY');
    }

    const recipients = Array.isArray(params.to) ? params.to : [params.to];
    const response = await this.client.emails.send(
      {
        from: params.from,
        to: recipients,
        subject: params.subject,
        html: params.html,
        text: params.text,
        replyTo: params.replyTo,
        tags: params.tags,
      },
      params.idempotencyKey
        ? { idempotencyKey: params.idempotencyKey }
        : undefined,
    );

    if (response.error) {
      throw new Error(
        `Resend API error (${response.error.name}): ${response.error.message}`,
      );
    }

    return {
      provider: this.providerName,
      messageId: response.data?.id || `resend-${Date.now()}`,
      accepted: true,
    };
  }
}
