export type PaystackTransactionStatus = 'PENDING' | 'SUCCESS' | 'FAILED' | 'ABANDONED';
export type PaystackPaymentType = 'INVOICE_PAYMENT' | 'PSC_PRODUCT_ACTIVATION';

export interface PaystackInitializeParams {
  email: string;
  amount: number; // in NGN (Naira). Converted to kobo (amount * 100) for Paystack API.
  reference?: string;
  callbackUrl?: string;
  metadata?: Record<string, any>;
  channels?: string[];
  currency?: string;
}

export interface PaystackInitializeData {
  authorizationUrl: string;
  accessCode: string;
  reference: string;
  amount: number;
  currency: string;
}

export interface PaystackVerifyData {
  reference: string;
  status: 'success' | 'failed' | 'abandoned';
  amount: number; // in NGN (Naira)
  currency: string;
  paidAt?: Date;
  channel?: string;
  customerEmail: string;
  gatewayResponse?: string;
  metadata?: Record<string, any>;
}

export interface PaystackTransactionRecord {
  id: string;
  reference: string;
  amount: number; // in NGN
  currency: string;
  status: PaystackTransactionStatus;
  type: PaystackPaymentType;
  pscId: string;
  invoiceId?: string;
  customerEmail: string;
  authorizationUrl?: string;
  accessCode?: string;
  paidAt?: Date;
  metadata?: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
}

export interface PaystackWebhookEvent {
  event: string;
  data: {
    id?: number;
    domain?: string;
    status: string;
    reference: string;
    amount: number; // in kobo
    message?: string;
    gateway_response?: string;
    paid_at?: string;
    created_at?: string;
    channel?: string;
    currency: string;
    ip_address?: string;
    metadata?: Record<string, any>;
    customer?: {
      id?: number;
      first_name?: string;
      last_name?: string;
      email: string;
      customer_code?: string;
      phone?: string;
    };
    [key: string]: any;
  };
}

