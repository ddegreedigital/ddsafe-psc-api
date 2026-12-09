export const NotificationEvents = {
  PSC_REGISTERED: 'psc.registered',
  PSC_VERIFICATION_UPDATED: 'psc.verification.updated',
  PSC_PRODUCT_ACTIVATED: 'psc.product.activated',
  INVOICE_ISSUED: 'billing.invoice.issued',
  INVOICE_PAID: 'billing.invoice.paid',
  SUBSCRIPTION_PAID: 'billing.subscription.paid',
  ESTATE_ADMIN_INVITED: 'auth.estate_admin.invited',
  CONTRACT_TERMINATION_REQUESTED: 'contracts.termination.requested',
} as const;

export interface PscRegisteredEvent {
  pscId: string;
  legalCompanyName: string;
  businessEmail: string;
  nscdcLicenceNumber: string;
}

export interface PscVerificationUpdatedEvent {
  pscId: string;
  legalCompanyName: string;
  businessEmail: string;
  verificationStatus: string;
}

export interface PscProductActivatedEvent {
  pscId: string;
  legalCompanyName: string;
  businessEmail: string;
  billingFrequency: 'MONTHLY' | 'ANNUAL';
}

export interface InvoiceIssuedEvent {
  pscId: string;
  invoiceId: string;
  invoiceNumber: string;
  estateId: string;
  estateName?: string;
  recipientEmail: string;
  totalAmount: number;
  currency: string;
  dueDate: Date | string;
}

export interface InvoicePaidEvent {
  pscId: string;
  invoiceId: string;
  invoiceNumber: string;
  estateId: string;
  estateName?: string;
  recipientEmail: string;
  amountPaid: number;
  currency: string;
  paymentMethod?: string;
  paymentReference?: string;
  paidAt: Date | string;
}

export interface SubscriptionPaidEvent {
  pscId: string;
  legalCompanyName?: string;
  recipientEmail: string;
  billingFrequency: 'MONTHLY' | 'ANNUAL';
  amountPaid: number;
  currency: string;
  paymentReference: string;
  paidAt: Date | string;
}

export interface EstateAdminInvitedEvent {
  pscId: string;
  userId: string;
  fullName: string;
  email: string;
  estateId: string;
  pscCompanyName?: string;
  onboardingState?: string;
}

export interface ContractTerminationRequestedEvent {
  pscId: string;
  requestId: string;
  contractId: string;
  contractReference: string;
  estateId: string;
  requestedByUserId: string;
  requestedByEmail: string;
  reason: string;
  preferredEndDate?: Date | string;
}
