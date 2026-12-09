import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  EstateAdminInvitedEvent,
  InvoiceIssuedEvent,
  InvoicePaidEvent,
  NotificationEvents,
  PscProductActivatedEvent,
  PscRegisteredEvent,
  PscVerificationUpdatedEvent,
  SubscriptionPaidEvent,
} from '../events/notification-events';
import { EmailService } from '../services/email.service';
import {
  renderEstateAdminWelcomeEmail,
  renderInvoiceIssuedEmail,
  renderInvoicePaymentReceiptEmail,
  renderPscProductActivatedEmail,
  renderPscVerificationStatusEmail,
  renderPscWelcomeEmail,
  renderSubscriptionPaymentReceiptEmail,
} from '../templates/email-templates';

@Injectable()
export class DomainEmailListener {
  constructor(private readonly emailService: EmailService) {}

  @OnEvent(NotificationEvents.PSC_REGISTERED, { async: true })
  async handlePscRegistered(event: PscRegisteredEvent): Promise<void> {
    const rendered = renderPscWelcomeEmail({
      legalCompanyName: event.legalCompanyName,
      nscdcLicenceNumber: event.nscdcLicenceNumber,
      frontendUrl: this.emailService.getFrontendUrl(),
    });

    await this.emailService.sendTemplatedEmail({
      pscId: event.pscId,
      to: event.businessEmail,
      templateKey: 'PSC_WELCOME',
      rendered,
      idempotencyKey: `psc-welcome-${event.pscId}`,
      tags: [{ name: 'category', value: 'psc_onboarding' }],
    });
  }

  @OnEvent(NotificationEvents.PSC_VERIFICATION_UPDATED, { async: true })
  async handlePscVerificationUpdated(
    event: PscVerificationUpdatedEvent,
  ): Promise<void> {
    const rendered = renderPscVerificationStatusEmail({
      legalCompanyName: event.legalCompanyName,
      verificationStatus: event.verificationStatus,
      frontendUrl: this.emailService.getFrontendUrl(),
    });

    await this.emailService.sendTemplatedEmail({
      pscId: event.pscId,
      to: event.businessEmail,
      templateKey: 'PSC_VERIFICATION_STATUS',
      rendered,
      idempotencyKey: `psc-verification-${event.pscId}-${event.verificationStatus}`,
      tags: [{ name: 'category', value: 'psc_verification' }],
    });
  }

  @OnEvent(NotificationEvents.PSC_PRODUCT_ACTIVATED, { async: true })
  async handlePscProductActivated(
    event: PscProductActivatedEvent,
  ): Promise<void> {
    const rendered = renderPscProductActivatedEmail({
      legalCompanyName: event.legalCompanyName,
      billingFrequency: event.billingFrequency,
      frontendUrl: this.emailService.getFrontendUrl(),
    });

    await this.emailService.sendTemplatedEmail({
      pscId: event.pscId,
      to: event.businessEmail,
      templateKey: 'PSC_PRODUCT_ACTIVATED',
      rendered,
      idempotencyKey: `psc-activated-${event.pscId}`,
      tags: [{ name: 'category', value: 'psc_activation' }],
    });
  }

  @OnEvent(NotificationEvents.INVOICE_ISSUED, { async: true })
  async handleInvoiceIssued(event: InvoiceIssuedEvent): Promise<void> {
    const rendered = renderInvoiceIssuedEmail({
      invoiceNumber: event.invoiceNumber,
      estateName: event.estateName || event.estateId,
      totalAmount: event.totalAmount,
      currency: event.currency,
      dueDate: event.dueDate,
      frontendUrl: this.emailService.getFrontendUrl(),
    });

    await this.emailService.sendTemplatedEmail({
      pscId: event.pscId,
      to: event.recipientEmail,
      templateKey: 'INVOICE_ISSUED',
      rendered,
      idempotencyKey: `invoice-issued-${event.invoiceId}`,
      metadata: { invoiceId: event.invoiceId, estateId: event.estateId },
      tags: [{ name: 'category', value: 'billing_invoice' }],
    });
  }

  @OnEvent(NotificationEvents.INVOICE_PAID, { async: true })
  async handleInvoicePaid(event: InvoicePaidEvent): Promise<void> {
    const rendered = renderInvoicePaymentReceiptEmail({
      invoiceNumber: event.invoiceNumber,
      estateName: event.estateName || event.estateId,
      amountPaid: event.amountPaid,
      currency: event.currency,
      paymentMethod: event.paymentMethod,
      paymentReference: event.paymentReference,
      paidAt: event.paidAt,
      frontendUrl: this.emailService.getFrontendUrl(),
    });

    const refPart = event.paymentReference || String(Date.now());
    await this.emailService.sendTemplatedEmail({
      pscId: event.pscId,
      to: event.recipientEmail,
      templateKey: 'INVOICE_PAYMENT_RECEIPT',
      rendered,
      idempotencyKey: `invoice-paid-${event.invoiceId}-${refPart}`,
      metadata: { invoiceId: event.invoiceId, reference: event.paymentReference },
      tags: [{ name: 'category', value: 'billing_receipt' }],
    });
  }

  @OnEvent(NotificationEvents.SUBSCRIPTION_PAID, { async: true })
  async handleSubscriptionPaid(event: SubscriptionPaidEvent): Promise<void> {
    const rendered = renderSubscriptionPaymentReceiptEmail({
      companyName: event.legalCompanyName || event.pscId,
      billingFrequency: event.billingFrequency,
      amountPaid: event.amountPaid,
      currency: event.currency,
      paymentReference: event.paymentReference,
      paidAt: event.paidAt,
      frontendUrl: this.emailService.getFrontendUrl(),
    });

    await this.emailService.sendTemplatedEmail({
      pscId: event.pscId,
      to: event.recipientEmail,
      templateKey: 'SUBSCRIPTION_PAYMENT_RECEIPT',
      rendered,
      idempotencyKey: `subscription-paid-${event.pscId}-${event.paymentReference}`,
      metadata: { reference: event.paymentReference },
      tags: [{ name: 'category', value: 'subscription_receipt' }],
    });
  }

  @OnEvent(NotificationEvents.ESTATE_ADMIN_INVITED, { async: true })
  async handleEstateAdminInvited(
    event: EstateAdminInvitedEvent,
  ): Promise<void> {
    const rendered = renderEstateAdminWelcomeEmail({
      fullName: event.fullName,
      pscCompanyName: event.pscCompanyName || event.pscId,
      estateId: event.estateId,
      frontendUrl: this.emailService.getFrontendUrl(),
    });

    await this.emailService.sendTemplatedEmail({
      pscId: event.pscId,
      to: event.email,
      templateKey: 'ESTATE_ADMIN_WELCOME',
      rendered,
      idempotencyKey: `estate-admin-welcome-${event.userId}`,
      metadata: {
        userId: event.userId,
        estateId: event.estateId,
        onboardingState: event.onboardingState,
      },
      tags: [{ name: 'category', value: 'client_onboarding' }],
    });
  }
}
