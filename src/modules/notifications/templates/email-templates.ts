export type EmailTemplateKey =
  | 'PSC_WELCOME'
  | 'PSC_VERIFICATION_STATUS'
  | 'PSC_PRODUCT_ACTIVATED'
  | 'INVOICE_ISSUED'
  | 'INVOICE_PAYMENT_RECEIPT'
  | 'SUBSCRIPTION_PAYMENT_RECEIPT'
  | 'ESTATE_ADMIN_WELCOME';

export interface RenderedEmailTemplate {
  subject: string;
  html: string;
  text: string;
}

export function escapeHtml(value: string | number | undefined | null): string {
  const str = value === undefined || value === null ? '' : String(value);
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatMoney(amount: number, currency = 'NGN'): string {
  const formatted = Number(amount || 0).toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${currency} ${formatted}`;
}

function formatDate(date: Date | string): string {
  const d = date instanceof Date ? date : new Date(date);
  return Number.isNaN(d.getTime()) ? String(date) : d.toISOString().slice(0, 10);
}

function wrapLayout(title: string, bodyHtml: string, frontendUrl: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:24px;background:#f4f6f8;font-family:Arial,Helvetica,sans-serif;color:#1f2937;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:8px;overflow:hidden;border:1px solid #e5e7eb;">
    <div style="background:#0f172a;color:#ffffff;padding:20px 24px;">
      <h1 style="margin:0;font-size:18px;letter-spacing:0.3px;">DDSafe PSC Platform</h1>
    </div>
    <div style="padding:24px;line-height:1.6;font-size:14px;">
      ${bodyHtml}
      <p style="margin-top:24px;">
        <a href="${escapeHtml(frontendUrl)}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:600;">Open DDSafe PSC Portal</a>
      </p>
    </div>
    <div style="background:#f9fafb;padding:14px 24px;font-size:12px;color:#6b7280;border-top:1px solid #e5e7eb;">
      This is an automated notification from DDSafe PSC. Please do not reply directly unless directed.
    </div>
  </div>
</body>
</html>`;
}

export function renderPscWelcomeEmail(
  params: {
    legalCompanyName: string;
    nscdcLicenceNumber: string;
    frontendUrl: string;
  },
): RenderedEmailTemplate {
  const subject = `Welcome to DDSafe PSC — ${params.legalCompanyName}`;
  const html = wrapLayout(
    subject,
    `<h2 style="margin-top:0;">Registration Received</h2>
     <p>Hello <strong>${escapeHtml(params.legalCompanyName)}</strong>,</p>
     <p>Your Private Security Company profile has been registered on DDSafe PSC (NSCDC Licence: <strong>${escapeHtml(params.nscdcLicenceNumber)}</strong>).</p>
     <p>Next steps to unlock multi-site estate operations:</p>
     <ul>
       <li>Complete CAC &amp; NSCDC verification</li>
       <li>Connect at least 3 qualifying client estates</li>
       <li>Activate your PSC Multi-Site subscription</li>
     </ul>`,
    params.frontendUrl,
  );
  const text = `Welcome to DDSafe PSC, ${params.legalCompanyName}. Your company profile (NSCDC Licence: ${params.nscdcLicenceNumber}) is registered. Complete CAC & NSCDC verification and connect qualifying estates at ${params.frontendUrl}.`;
  return { subject, html, text };
}

export function renderPscVerificationStatusEmail(params: {
  legalCompanyName: string;
  verificationStatus: string;
  frontendUrl: string;
}): RenderedEmailTemplate {
  const statusLabel = params.verificationStatus.replace(/_/g, ' ');
  const subject = `DDSafe PSC Verification Update: ${statusLabel}`;
  const html = wrapLayout(
    subject,
    `<h2 style="margin-top:0;">Company Verification Update</h2>
     <p>Hello <strong>${escapeHtml(params.legalCompanyName)}</strong>,</p>
     <p>Your company verification status has been updated to: <strong>${escapeHtml(statusLabel)}</strong>.</p>
     <p>Sign in to the DDSafe PSC portal to review your verification details and eligibility status.</p>`,
    params.frontendUrl,
  );
  const text = `Hello ${params.legalCompanyName}, your DDSafe PSC verification status is now: ${statusLabel}. Review details at ${params.frontendUrl}.`;
  return { subject, html, text };
}

export function renderPscProductActivatedEmail(params: {
  legalCompanyName: string;
  billingFrequency: 'MONTHLY' | 'ANNUAL';
  frontendUrl: string;
}): RenderedEmailTemplate {
  const subject = `DDSafe Multi-Site Product Activated — ${params.legalCompanyName}`;
  const html = wrapLayout(
    subject,
    `<h2 style="margin-top:0;">Multi-Site Operations Unlocked</h2>
     <p>Hello <strong>${escapeHtml(params.legalCompanyName)}</strong>,</p>
     <p>Your DDSafe PSC Multi-Site product is now <strong>ACTIVE</strong> on the <strong>${escapeHtml(params.billingFrequency)}</strong> plan.</p>
     <p>You can now manage cross-estate rosters, live patrol monitoring, incident dispatch, and consolidated billing.</p>`,
    params.frontendUrl,
  );
  const text = `Hello ${params.legalCompanyName}, your DDSafe PSC Multi-Site product (${params.billingFrequency}) is now ACTIVE. Sign in at ${params.frontendUrl}.`;
  return { subject, html, text };
}

export function renderInvoiceIssuedEmail(params: {
  invoiceNumber: string;
  estateName: string;
  totalAmount: number;
  currency: string;
  dueDate: Date | string;
  frontendUrl: string;
}): RenderedEmailTemplate {
  const amountText = formatMoney(params.totalAmount, params.currency);
  const dueText = formatDate(params.dueDate);
  const subject = `Invoice ${params.invoiceNumber} Issued (${amountText})`;
  const html = wrapLayout(
    subject,
    `<h2 style="margin-top:0;">New Security Service Invoice</h2>
     <p>Invoice <strong>${escapeHtml(params.invoiceNumber)}</strong> has been issued for <strong>${escapeHtml(params.estateName)}</strong>.</p>
     <table style="width:100%;border-collapse:collapse;margin:16px 0;">
       <tr><td style="padding:6px 0;color:#6b7280;">Amount Due</td><td style="padding:6px 0;font-weight:700;">${escapeHtml(amountText)}</td></tr>
       <tr><td style="padding:6px 0;color:#6b7280;">Due Date</td><td style="padding:6px 0;font-weight:700;">${escapeHtml(dueText)}</td></tr>
     </table>`,
    params.frontendUrl,
  );
  const text = `Invoice ${params.invoiceNumber} for ${params.estateName} has been issued. Amount Due: ${amountText}. Due Date: ${dueText}. View at ${params.frontendUrl}.`;
  return { subject, html, text };
}

export function renderInvoicePaymentReceiptEmail(params: {
  invoiceNumber: string;
  estateName: string;
  amountPaid: number;
  currency: string;
  paymentMethod?: string;
  paymentReference?: string;
  paidAt: Date | string;
  frontendUrl: string;
}): RenderedEmailTemplate {
  const amountText = formatMoney(params.amountPaid, params.currency);
  const paidText = formatDate(params.paidAt);
  const subject = `Payment Receipt — Invoice ${params.invoiceNumber}`;
  const html = wrapLayout(
    subject,
    `<h2 style="margin-top:0;">Payment Received</h2>
     <p>Payment has been recorded for invoice <strong>${escapeHtml(params.invoiceNumber)}</strong> (${escapeHtml(params.estateName)}).</p>
     <table style="width:100%;border-collapse:collapse;margin:16px 0;">
       <tr><td style="padding:6px 0;color:#6b7280;">Amount Paid</td><td style="padding:6px 0;font-weight:700;">${escapeHtml(amountText)}</td></tr>
       <tr><td style="padding:6px 0;color:#6b7280;">Method</td><td style="padding:6px 0;">${escapeHtml(params.paymentMethod || 'N/A')}</td></tr>
       <tr><td style="padding:6px 0;color:#6b7280;">Reference</td><td style="padding:6px 0;">${escapeHtml(params.paymentReference || 'N/A')}</td></tr>
       <tr><td style="padding:6px 0;color:#6b7280;">Date</td><td style="padding:6px 0;">${escapeHtml(paidText)}</td></tr>
     </table>`,
    params.frontendUrl,
  );
  const text = `Payment received for Invoice ${params.invoiceNumber} (${params.estateName}): ${amountText} on ${paidText}. Ref: ${params.paymentReference || 'N/A'}.`;
  return { subject, html, text };
}

export function renderSubscriptionPaymentReceiptEmail(params: {
  companyName: string;
  billingFrequency: 'MONTHLY' | 'ANNUAL';
  amountPaid: number;
  currency: string;
  paymentReference: string;
  paidAt: Date | string;
  frontendUrl: string;
}): RenderedEmailTemplate {
  const amountText = formatMoney(params.amountPaid, params.currency);
  const paidText = formatDate(params.paidAt);
  const subject = `Subscription Payment Receipt — DDSafe PSC (${params.billingFrequency})`;
  const html = wrapLayout(
    subject,
    `<h2 style="margin-top:0;">Subscription Payment Confirmed</h2>
     <p>Thank you, <strong>${escapeHtml(params.companyName)}</strong>. Your <strong>${escapeHtml(params.billingFrequency)}</strong> subscription payment has been confirmed.</p>
     <table style="width:100%;border-collapse:collapse;margin:16px 0;">
       <tr><td style="padding:6px 0;color:#6b7280;">Amount Paid</td><td style="padding:6px 0;font-weight:700;">${escapeHtml(amountText)}</td></tr>
       <tr><td style="padding:6px 0;color:#6b7280;">Reference</td><td style="padding:6px 0;">${escapeHtml(params.paymentReference)}</td></tr>
       <tr><td style="padding:6px 0;color:#6b7280;">Date</td><td style="padding:6px 0;">${escapeHtml(paidText)}</td></tr>
     </table>`,
    params.frontendUrl,
  );
  const text = `Subscription payment confirmed for ${params.companyName} (${params.billingFrequency}): ${amountText} on ${paidText}. Ref: ${params.paymentReference}.`;
  return { subject, html, text };
}

export function renderEstateAdminWelcomeEmail(params: {
  fullName: string;
  pscCompanyName: string;
  estateId: string;
  frontendUrl: string;
}): RenderedEmailTemplate {
  const loginUrl = `${params.frontendUrl.replace(/\/+$/, '')}/login`;
  const subject = `Client Portal Access Granted — ${params.pscCompanyName}`;
  const html = wrapLayout(
    subject,
    `<h2 style="margin-top:0;">Welcome to the DDSafe Client Portal</h2>
     <p>Hello <strong>${escapeHtml(params.fullName)}</strong>,</p>
     <p><strong>${escapeHtml(params.pscCompanyName)}</strong> has granted you Estate Client Admin access for estate/site <strong>${escapeHtml(params.estateId)}</strong>.</p>
     <table style="width:100%;border-collapse:collapse;margin:16px 0;">
       <tr><td style="padding:6px 0;color:#6b7280;">Security Provider</td><td style="padding:6px 0;font-weight:700;">${escapeHtml(params.pscCompanyName)}</td></tr>
       <tr><td style="padding:6px 0;color:#6b7280;">Estate / Site Scope</td><td style="padding:6px 0;font-weight:700;">${escapeHtml(params.estateId)}</td></tr>
       <tr><td style="padding:6px 0;color:#6b7280;">Portal Login URL</td><td style="padding:6px 0;"><a href="${escapeHtml(loginUrl)}">${escapeHtml(loginUrl)}</a></td></tr>
     </table>
     <p><strong>Next step:</strong> Please check your inbox for a separate verification email from the <strong>DDSafe Identity Service</strong> to verify your email address and set your password before signing in.</p>`,
    loginUrl,
  );
  const text = `Hello ${params.fullName}, ${params.pscCompanyName} has granted you Estate Client Admin access for ${params.estateId}. Login URL: ${loginUrl}. Please check your inbox for a separate verification email from DDSafe Identity Service to set your password.`;
  return { subject, html, text };
}
