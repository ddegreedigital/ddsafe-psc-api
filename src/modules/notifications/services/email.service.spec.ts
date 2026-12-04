import { ConfigService } from '@nestjs/config';
import { LocalEmailAdapter } from '../adapters/local-email.adapter';
import { ResendEmailAdapter } from '../adapters/resend-email.adapter';
import { DomainEmailListener } from '../listeners/domain-email.listener';
import { IEmailProviderPort } from '../ports/email-provider.port';
import {
  escapeHtml,
  renderPscWelcomeEmail,
} from '../templates/email-templates';
import { EmailService } from './email.service';

describe('Notifications / EmailService', () => {
  it('should fail fast in production if EMAIL_PROVIDER=resend without a valid RESEND_API_KEY', () => {
    const prodConfig = new ConfigService({
      NODE_ENV: 'production',
      EMAIL_PROVIDER: 'resend',
      RESEND_API_KEY: 're_mock_12345',
    });

    expect(() => new ResendEmailAdapter(prodConfig)).toThrow(
      /RESEND_API_KEY must be configured with a non-mock key/,
    );
  });

  it('should mark ResendEmailAdapter as configured when a non-mock key is supplied', () => {
    const config = new ConfigService({
      NODE_ENV: 'test',
      EMAIL_PROVIDER: 'resend',
      RESEND_API_KEY: 're_live_test_key_abc123',
    });

    const adapter = new ResendEmailAdapter(config);
    expect(adapter.isConfigured).toBe(true);
  });

  it('should send templated email via LocalEmailAdapter and enforce idempotency', async () => {
    const localAdapter = new LocalEmailAdapter();
    const config = new ConfigService({
      EMAIL_FROM_NAME: 'DDSafe PSC',
      EMAIL_FROM_ADDRESS: 'noreply@ddsafe.ng',
      EMAIL_FRONTEND_URL: 'https://psc.ddsafe.ng',
    });
    const emailService = new EmailService(localAdapter, config);

    const rendered = renderPscWelcomeEmail({
      legalCompanyName: 'SecureForce <Nigeria> Ltd',
      nscdcLicenceNumber: 'NSCDC/001',
      frontendUrl: emailService.getFrontendUrl(),
    });

    expect(rendered.html).toContain(escapeHtml('SecureForce <Nigeria> Ltd'));
    expect(rendered.html).not.toContain('<Nigeria>');

    const first = await emailService.sendTemplatedEmail({
      pscId: 'psc-001',
      to: 'Admin@SecureForce.ng ',
      templateKey: 'PSC_WELCOME',
      rendered,
      idempotencyKey: 'psc-welcome-psc-001',
    });

    const second = await emailService.sendTemplatedEmail({
      pscId: 'psc-001',
      to: 'admin@secureforce.ng',
      templateKey: 'PSC_WELCOME',
      rendered,
      idempotencyKey: 'psc-welcome-psc-001',
    });

    expect(first?.status).toBe('SENT');
    expect(first?.recipientEmail).toBe('admin@secureforce.ng');
    expect(second?.id).toBe(first?.id);
    expect(localAdapter.getSentEmails()).toHaveLength(1);
  });

  it('should record FAILED status without throwing by default when provider rejects', async () => {
    const failingProvider: IEmailProviderPort = {
      providerName: 'resend',
      isConfigured: true,
      send: jest.fn().mockRejectedValue(new Error('Resend 429 rate limited')),
    };
    const config = new ConfigService({});
    const emailService = new EmailService(failingProvider, config);

    const result = await emailService.sendTemplatedEmail({
      pscId: 'psc-002',
      to: 'ops@example.com',
      templateKey: 'PSC_VERIFICATION_STATUS',
      rendered: {
        subject: 'Verification Update',
        html: '<p>Verified</p>',
        text: 'Verified',
      },
    });

    expect(result?.status).toBe('FAILED');
    expect(result?.errorMessage).toContain('Resend 429 rate limited');
  });

  it('should handle DomainEmailListener events and dispatch emails', async () => {
    const localAdapter = new LocalEmailAdapter();
    const config = new ConfigService({});
    const emailService = new EmailService(localAdapter, config);
    const listener = new DomainEmailListener(emailService);

    await listener.handleInvoiceIssued({
      pscId: 'psc-001',
      invoiceId: 'inv-100',
      invoiceNumber: 'INV-2026-100',
      estateId: 'estate-1',
      estateName: 'OderaSafe Estate',
      recipientEmail: 'accounts@oderasafe.ng',
      totalAmount: 250000,
      currency: 'NGN',
      dueDate: new Date('2026-12-31'),
    });

    const sent = localAdapter.getSentEmails();
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('accounts@oderasafe.ng');
    expect(sent[0].subject).toContain('INV-2026-100');
  });
});
