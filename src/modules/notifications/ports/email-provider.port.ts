export const EMAIL_PROVIDER_PORT = 'EMAIL_PROVIDER_PORT';

export interface EmailTag {
  name: string;
  value: string;
}

export interface SendEmailParams {
  to: string | string[];
  from: string;
  replyTo?: string;
  subject: string;
  html: string;
  text?: string;
  idempotencyKey?: string;
  tags?: EmailTag[];
}

export interface SendEmailResult {
  provider: 'resend' | 'local-fallback';
  messageId: string;
  accepted: boolean;
}

export interface IEmailProviderPort {
  readonly providerName: 'resend' | 'local-fallback';
  readonly isConfigured: boolean;
  send(params: SendEmailParams): Promise<SendEmailResult>;
}
