export type InvoiceStatus = 'DRAFT' | 'ISSUED' | 'PAID' | 'OVERDUE' | 'CANCELLED';
export type InvoiceApprovalStage = 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'ISSUED';

export interface InvoiceLineItem {
  description: string;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
}

export interface Invoice {
  id: string;
  pscId: string;
  estateId: string;
  estateName: string;
  contractId: string;
  contractReference: string;
  invoiceNumber: string;
  billingPeriod: string; // e.g. "2026-11"
  lineItems: InvoiceLineItem[];
  subtotal: number;
  taxAmount: number; // e.g. 7.5% VAT
  adjustmentAmount: number;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  currency: string;
  dueDate: Date;
  status: InvoiceStatus;
  approvalStage?: InvoiceApprovalStage;
  createdByUserId?: string;
  submittedByUserId?: string;
  submittedAt?: Date;
  approvedByUserId?: string;
  approvedAt?: Date;
  issuedByUserId?: string;
  approvalNotes?: string;
  paymentMethod?: string;
  paymentReference?: string;
  paidAt?: Date;
  issuedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}
