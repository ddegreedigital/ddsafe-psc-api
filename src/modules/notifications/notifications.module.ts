import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LocalEmailAdapter } from './adapters/local-email.adapter';
import { ResendEmailAdapter } from './adapters/resend-email.adapter';
import { NotificationsController } from './controllers/notifications.controller';
import { DomainEmailListener } from './listeners/domain-email.listener';
import { EMAIL_PROVIDER_PORT } from './ports/email-provider.port';
import { EmailService } from './services/email.service';
import { InAppNotificationsService } from './services/in-app-notifications.service';

@Global()
@Module({
  controllers: [NotificationsController],
  providers: [
    ResendEmailAdapter,
    LocalEmailAdapter,
    {
      provide: EMAIL_PROVIDER_PORT,
      useFactory: (
        configService: ConfigService,
        resendAdapter: ResendEmailAdapter,
        localAdapter: LocalEmailAdapter,
      ) => {
        const provider =
          configService.get<string>('EMAIL_PROVIDER')?.trim().toLowerCase() || '';
        const useResend =
          (provider === 'resend' || (!provider && resendAdapter.isConfigured)) &&
          resendAdapter.isConfigured;
        return useResend ? resendAdapter : localAdapter;
      },
      inject: [ConfigService, ResendEmailAdapter, LocalEmailAdapter],
    },
    EmailService,
    InAppNotificationsService,
    DomainEmailListener,
  ],
  exports: [
    EmailService,
    InAppNotificationsService,
    EMAIL_PROVIDER_PORT,
    LocalEmailAdapter,
  ],
})
export class NotificationsModule {}
