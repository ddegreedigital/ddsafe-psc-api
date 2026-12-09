# DDSafe PSC Multi-Site Platform — Frontend Developer Integration Guide

> **Target Audience:** Frontend Engineers (React, Next.js, Vue, Mobile React Native / Flutter)  
> **API Version:** `1.0.0` | **Backend Framework:** NestJS / TypeScript  
> **Base URL (Local):** `http://localhost:5000/api/v1`  
> **Interactive Swagger UI:** [http://localhost:5000/api/docs](http://localhost:5000/api/docs)  
> **OpenAPI JSON Spec:** [http://localhost:5000/api/docs-json](http://localhost:5000/api/docs-json) or `./openapi.json`

---

## Table of Contents
1. [Architecture & Mental Model](#1-architecture--mental-model)
2. [Quick Start & Staging Test Credentials](#2-quick-start--staging-test-credentials)
3. [Global API Conventions & Envelopes](#3-global-api-conventions--envelopes)
4. [Authentication, User Roles & Tenant Isolation](#4-authentication-user-roles--tenant-isolation)
5. [Complete Screen-by-Screen Integration Guide](#5-complete-screen-by-screen-integration-guide)
   - [Phase 1: PSC Registration, CAC Verification & Activation (Steps 1–3)](#phase-1-psc-registration-cac-verification--activation-steps-13)
   - [Phase 2: Authentication & Team Management](#phase-2-authentication--team-management)
   - [Phase 3: Guard Workforce Pool & Compliance (Step 4)](#phase-3-guard-workforce-pool--compliance-step-4)
   - [Phase 4: Service Catalog, Contracts & Sites (Steps 5–6)](#phase-4-service-catalog-contracts--sites-steps-56)
   - [Phase 5: Estate Admin Access Grant & Revocation (Steps 7 & 18)](#phase-5-estate-admin-access-grant--revocation-steps-7--18)
   - [Phase 6: Authorized Client Portfolio & Master Roster (Steps 8–9)](#phase-6-authorized-client-portfolio--master-roster-steps-89)
   - [Phase 7: Live Cross-Estate Operations, SOS & Standby Pool (Steps 11–13)](#phase-7-live-cross-estate-operations-sos--standby-pool-steps-1113)
   - [Phase 7b: Estate Access Requests, Site Details Sync & Supreme Guard SOS Backup Inbox](#phase-7b-estate-access-requests-site-details-sync--supreme-guard-sos-backup-inbox)
   - [Phase 8: Site Audits, Client Reports & Billing Invoices (Steps 14–16)](#phase-8-site-audits-client-reports--billing-invoices-steps-1416)
   - [Phase 9: D-Degree Platform Admin Console](#phase-9-d-degree-platform-admin-console)
6. [Ready-to-Use Frontend API Client (TypeScript + Axios)](#6-ready-to-use-frontend-api-client-typescript--axios)
7. [Paystack Payment Gateway Integration (Web / Mobile)](#7-paystack-payment-gateway-integration-web--mobile)
8. [Critical Business Rules & Common Pitfalls](#8-critical-business-rules--common-pitfalls)
9. [Phase 10 — Extended HR, Payroll, Armory, NDPA 2023, SLA, Uploads, Client CRM & RBAC](#9-phase-10--extended-hr-payroll-armory-ndpa-2023-sla-uploads-client-crm--rbac)
   - [Phase 11 — Client Portal (`/client/*`), In-App Notifications, User Deactivation, Invite Token Rotation, Global Trainings & SOS RBAC](#phase-11--client-portal-client-in-app-notifications-user-deactivation-invite-token-rotation-global-trainings--sos-rbac)

---

## 1. Architecture & Mental Model

The DDSafe ecosystem consists of three key architectural tiers:

1. **DDSafe Hub (System of Record for Estates):**  
   Manages individual estate residents, gates, access codes, and day-to-day estate security operations.
2. **DDSafe PSC Platform (This Backend):**  
   Dedicated multi-site SaaS platform that allows Private Security Companies (PSCs) managing **3 or more qualifying estates** to manage cross-estate contracts, guard workforce, rosters, shifts, live cross-estate ops, incidents, audits, and consolidated billing.
3. **DDSafe Identity Service (Central Auth & JWKS):**  
   Central OAuth2/OpenID-style provider issuing RS256 JWT tokens. The PSC backend acts as a secure reverse-proxy and local fallback provider for all `/api/v1/auth/*` requests with audience `product: "psc"`.

```
┌───────────────────────────────────────────────────────────┐
│              DDSafe Frontend Web / Mobile App             │
└──────────────┬────────────────────────────┬───────────────┘
               │ (Bearer JWT Token)         │ (Paystack Inline Checkout)
               ▼                            ▼
┌──────────────────────────────┐     ┌──────────────────────┐
│  DDSafe PSC Backend (NestJS) │     │ Paystack Payment API │
│  http://localhost:5000/api/v1│     └──────────────────────┘
└──────────────┬───────────────┘
               ├────────────────────────────┬────────────────────────┐
               ▼                            ▼                        ▼
┌──────────────────────────────┐ ┌──────────────────────┐ ┌────────────────────┐
│ DDSafe Identity Service      │ │ QoreID CAC Registry  │ │ Shared PostgreSQL  │
│ (JWKS / RS256 Verification)  │ │ (Automated CAC Check)│ │ (Multi-Tenant DB)  │
└──────────────────────────────┘ └──────────────────────┘ └────────────────────┘
```

---

## 2. Quick Start & Staging Test Credentials

### Start the Backend Locally
```bash
npm.cmd run start:dev
```
* **Base URL:** `http://localhost:5000/api/v1`
* **Swagger UI:** `http://localhost:5000/api/docs`

### Pre-Seeded Staging Accounts
Run `npm.cmd run seed` to populate the database with ready-to-test seed records:

| Role | Email | Password | Context |
|---|---|---|---|
| **PSC Super-Admin** | `admin@secureforce.ng` | `SecureP@ssw0rd2026` | Full PSC Company management (`psc-secureforce-001`) |
| **Supreme Guard** | `supreme.guard@secureforce.ng` | `SecureP@ssw0rd2026` | Cross-estate operations, rosters, SOS, standby pool |
| **Platform Admin** | `platform.admin@ddsafe.ng` | *(Set via env)* | D-Degree internal compliance & verification overrides |

### Pre-Seeded Resource IDs for Testing
* **PSC Company ID:** `psc-secureforce-001` (SecureForce Security Services Ltd)
* **Client Estate ID:** `estate-oderasafe` (OderaSafe Estate)
* **Contract ID:** `contract-oderasafe-001` (CNT-ODERA-2026-001)
* **Site ID:** `site-oderasafe-001`
* **Guard ID:** `guard-seed-001`
* **Invoice ID:** `inv-001`

---

## 3. Global API Conventions & Envelopes

### Standard Headers
Every authenticated request from the frontend **MUST** include:
```http
Authorization: Bearer <access_token>
Content-Type: application/json
```

### Standard Success Response Format (`ApiResponseDto<T>`)
Every successful HTTP response (`200`, `201`) returns a consistent envelope:
```json
{
  "success": true,
  "message": "Authorized client portfolio loaded successfully",
  "data": { ... },
  "meta": {
    "count": 10,
    "page": 1,
    "limit": 20
  }
}
```
* Always inspect `response.data.data` in your Axios / Fetch caller to access the primary payload.
* `message` is a human-readable confirmation suitable for toast notifications.

### Standard Error Response Format
All errors (`400`, `401`, `403`, `404`, `409`, `422`, `500`) are handled globally by `AllExceptionsFilter`:
```json
{
  "statusCode": 400,
  "code": "BAD_REQUEST",
  "message": "Validation failed",
  "details": [
    "adminPassword must be longer than or equal to 12 characters",
    "businessEmail must be an email"
  ],
  "timestamp": "2026-11-12T10:15:30.000Z",
  "path": "/api/v1/psc/register"
}
```
* **Frontend Tip:** When `details` is present as an array, map over it to display field-level validation errors in forms.

---

## 4. Authentication, User Roles & Tenant Isolation

### User Roles Matrix
| Role Enum | Description | Key Visible Screens |
|---|---|---|
| `PSC_SUPER_ADMIN` | Managing Director / Owner of PSC | Company Settings, Contracts, Billing, Team, Workforce, Service Catalog |
| `SUPREME_GUARD` | Operations Commander across all authorized estates | Cross-Estate Ops, Master Roster, Incidents/SOS, Standby Pool, Site Audits |
| `PSC_ADMIN` | PSC Operations / HR Admin | Workforce Management, Roster Management |
| `PSC_BILLING_ADMIN` | PSC Accountant / Finance Officer | Invoices, Payments, Subscription |
| `ESTATE_ADMIN` | Estate Admin (Client) | PSC Access Management, Grant Revocation, Estate Audit Trail |
| `D_DEGREE_INTERNAL_ADMIN` | D-Degree Platform Compliance Admin | CAC Verification Overrides, PSC Company Suspensions |

### Strict Multi-Tenant Isolation
* When logged in as a **PSC User** (`PSC_SUPER_ADMIN`, `SUPREME_GUARD`, `PSC_ADMIN`), your `pscId` is securely bound to your JWT token.
* **DO NOT** attempt to pass a different `pscId` in query strings or request bodies. Doing so triggers a `403 Forbidden` (`Cross-tenant access denied`).
* If you omit `pscId`, the backend automatically resolves it from your token.

### Strict Prohibited Data Blacklist
The backend strictly forbids PSC users from accessing resident personal or financial data. Any request touching:
* `/wallet` (resident wallets)
* `/levies` (estate levies)
* `/community/*` (social hub)
* `/kyc` (full resident KYC records)  
...will immediately throw **`403 Forbidden`** and record a high-severity security audit log in the estate's audit trail.

---

## 5. Complete Screen-by-Screen Integration Guide

---

### Phase 1: PSC Registration, CAC Verification & Activation (Steps 1–3)

#### 1. Register PSC Company (Step 1)
* **Screen:** `Register Company`
* **Endpoint:** `POST /api/v1/psc/register`
* **Access:** Public (No token required)

**Request Body:**
```json
{
  "legalCompanyName": "SecureForce Security Services Ltd",
  "tradingName": "SecureForce PSC",
  "companyRegistrationNumber": "RC-1234567",
  "nscdcLicenceNumber": "NSCDC/SEC/2024/9981",
  "businessEmail": "contact@secureforce.ng",
  "businessPhone": "+2348012345678",
  "country": "Nigeria",
  "state": "Lagos",
  "city": "Ikeja",
  "businessAddress": "Plot 14, Commercial Avenue, Ikeja",
  "companyColor": "#1A365D",
  "logoUrl": "https://cdn.ddsafe.ng/logos/secureforce.png",
  "adminFullName": "Adeyemi Balogun",
  "adminJobTitle": "Managing Director",
  "adminEmail": "admin@secureforce.ng",
  "adminPhone": "+2348012345678",
  "adminPassword": "SecureP@ssw0rd2026",
  "termsAccepted": true,
  "privacyPolicyAccepted": true
}
```
* **Status Returned:** Automatically runs QoreID CAC & NSCDC licence verification during registration (`VERIFIED` when valid, `REJECTED` if CAC checks fail, or `PENDING_VERIFICATION` only if QoreID is transiently unreachable).
* **Next Action:** If `verificationStatus` is already `VERIFIED`, proceed to eligibility / onboarding. If `PENDING_VERIFICATION` or `REJECTED`, prompt the user to retry or update their RC number via `POST /api/v1/psc/:id/verify-cac`.

---

#### 2. Verify / Retry CAC Registration via QoreID (Step 2)
* **Screen:** `Company Verification Modal` (for retries, RC corrections, or upgrading to `premium` tier)
* **Endpoint:** `POST /api/v1/psc/:id/verify-cac`
* **Check Status:** `GET /api/v1/psc/:id/verification`

**Request Body (Optional override):**
```json
{
  "regNumber": "RC-1234567",
  "tier": "basic"
}
```

**Response Payload:**
```json
{
  "success": true,
  "data": {
    "cacVerification": {
      "provider": "QoreId",
      "reference": "QORE-CAC-1731316956000-A1B2C3D4",
      "status": "VERIFIED",
      "cacCheck": "verified",
      "nameMatch": true,
      "companyStatusActive": true
    },
    "company": {
      "id": "psc-secureforce-001",
      "verificationStatus": "VERIFIED"
    }
  }
}
```

---

#### 3. Check Multi-Site Eligibility (Step 2)
* **Screen:** `Multi-Site Eligibility Banner`
* **Endpoint:** `GET /api/v1/psc/:id/eligibility`

**Response Payload:**
```json
{
  "success": true,
  "data": {
    "id": "psc-secureforce-001",
    "verificationStatus": "VERIFIED",
    "activeEstateCount": 3,
    "eligibleForMultiSite": true,
    "eligibilityCheckedAt": "2026-11-12T10:10:00.000Z"
  }
}
```

> **Business Rule Alert:**  
> * If `activeEstateCount < 3`: `eligibleForMultiSite` is `false`. Show a banner directing the PSC to use single-estate Super-Guard tools until they manage at least 3 qualifying estates.  
> * If `eligibleForMultiSite` is `true`: Show the **Activate Multi-Site Platform** button.

---

#### 4. Product Activation & Paystack Subscription (Step 3)
* **Screen:** `Product Activation / Checkout`
* **Initialize Checkout:** `POST /api/v1/billing/subscription/initialize`
* **Direct Activation (Local / Manual Ref):** `POST /api/v1/psc/:id/activate`

**Request Body (`/billing/subscription/initialize`):**
```json
{
  "pscId": "psc-secureforce-001",
  "billingFrequency": "ANNUAL",
  "email": "admin@secureforce.ng",
  "callbackUrl": "https://psc.ddsafe.ng/onboarding/activation-success"
}
```

**Response Payload:**
```json
{
  "success": true,
  "data": {
    "authorizationUrl": "https://checkout.paystack.com/0123456789",
    "accessCode": "0123456789",
    "reference": "SUB-PSC-SECUREFORCE-001-ANNUAL-1731400000",
    "amount": 1500000,
    "currency": "NGN"
  }
}
```
* **Verify Payment & Complete Activation:**
  `GET /api/v1/billing/subscription/verify/:reference`
  Once verified, `isActivated` is set to `true` and the PSC workspace is unlocked.

---

### Phase 2: Authentication & Team Management

#### 1. User Login
* **Screen:** `Login Screen`
* **Endpoint:** `POST /api/v1/auth/login`
* **Access:** Public (Rate-limited to 5 attempts / min)

**Request Body:**
```json
{
  "email": "admin@secureforce.ng",
  "password": "SecureP@ssw0rd2026"
}
```

**Response Payload:**
```json
{
  "success": true,
  "data": {
    "accessToken": "eyJhbGciOiJSUzI1NiIs...",
    "refreshToken": "eyJhbGciOiJSUzI1NiIs...",
    "tokenType": "Bearer",
    "expiresIn": 86400,
    "user": {
      "id": "user-psc-admin-001",
      "pscId": "psc-secureforce-001",
      "email": "admin@secureforce.ng",
      "fullName": "Adeyemi Balogun",
      "role": "PSC_SUPER_ADMIN",
      "jobTitle": "Managing Director",
      "company": {
        "id": "psc-secureforce-001",
        "legalCompanyName": "SecureForce Security Services Ltd",
        "verificationStatus": "VERIFIED",
        "isActivated": true
      }
    }
  }
}
```
* Save `accessToken` and `refreshToken` in `localStorage` or secure cookie.

#### 2. Fetch Current Profile & Tenant Context
* **Endpoint:** `GET /api/v1/auth/me`
* Call on initial app load to hydrate state (user, roles, company status).

#### 3. Rotate Refresh Token
* **Endpoint:** `POST /api/v1/auth/refresh`
```json
{ "refreshToken": "eyJhbGciOiJSUzI1NiIs..." }
```

#### 4. Invite PSC Team Member (or Client Portal `ESTATE_ADMIN`)
* **Screen:** `Team Settings -> Invite Member` / `Client Portal -> Provision Login`
* **Endpoint:** `POST /api/v1/auth/users` (Requires `PSC_SUPER_ADMIN` or `PSC_ADMIN`)
```json
{
  "email": "supreme.guard@secureforce.ng",
  "fullName": "Commander Musa Danjuma",
  "phone": "+2348023456789",
  "jobTitle": "Chief Operations Officer",
  "role": "SUPREME_GUARD"
}
```
* **Client Portal (`ESTATE_ADMIN`) provisioning:** Pass `"role": "ESTATE_ADMIN"` and `"estateId": "<estate-id>"` (required for `ESTATE_ADMIN`). Triggers DDSafe Identity Service email verification (`POST /api/v1/auth/email/verify`) and password setup (`POST /api/v1/auth/password/setup`).

---

### Phase 3: Guard Workforce Pool & Compliance (Step 4)

#### 1. List Guards & Deployment Eligibility
* **Screen:** `Guard Workforce Pool`
* **Endpoint:** `GET /api/v1/workforce/guards`
* **Query Params:** `?page=1&limit=20&status=ACTIVE&search=Okafor`

#### 2. Check Ineligible Guards (Licence Compliance Alert)
* **Screen:** `Workforce -> Compliance Warnings`
* **Endpoint:** `GET /api/v1/workforce/guards/ineligible`
* Returns all guards who cannot be deployed due to:
  - Expired NSCDC licence
  - Unvetted background check
  - Inactive / On-Leave employment status

#### 3. Create Guard Profile (Super-Admin)
* **Screen:** `Add New Guard Profile`
* **Endpoint:** `POST /api/v1/workforce/guards`

**Request Body:**
```json
{
  "firstName": "Emeka",
  "lastName": "Okafor",
  "employeeReferenceNumber": "EMP-SF-0042",
  "phone": "+2348022223333",
  "email": "emeka.okafor@example.com",
  "address": "Block 4, Flat 2, Low Cost Housing Estate, Agege, Lagos",
  "employmentStatus": "ACTIVE",
  "vettingStatus": "VETTED",
  "guarantor": {
    "fullName": "Alhaji Musa Bello",
    "phone": "+2348033334444",
    "email": "musa.bello@example.com",
    "address": "12 Airport Road, Ikeja, Lagos",
    "relationship": "Uncle / Community Leader"
  },
  "licence": {
    "licenceNumber": "NSCDC/GRD/2023/45892",
    "issuingAuthority": "Nigeria Security and Civil Defence Corps (NSCDC)",
    "issueDate": "2023-01-15",
    "expiryDate": "2027-01-14",
    "documentUrl": "https://cdn.ddsafe.ng/licences/grd-45892.pdf"
  },
  "payroll": {
    "basicSalary": 85000,
    "allowances": 15000,
    "bankName": "First Bank of Nigeria",
    "accountNumber": "3098765432",
    "accountName": "Emeka Sunday Okafor"
  }
}
```

#### 4. Guard Self-Onboarding & Application Approval Queue
* **Screen:** `Public Guard Onboarding Link`
* **Endpoint:** `POST /api/v1/workforce/guards/self-onboard` (Public / Guard)
* Uses `inviteToken` generated by admin (`INV-...`). Newly self-onboarded guards enter with `vettingStatus: "PENDING_VETTING"` and `employmentStatus: "PROBATION"`.

* **List Guard Applications Queue:** `GET /api/v1/workforce/guards/applications?vettingStatus=PENDING_VETTING&page=1&limit=20`
* **Approve Guard Application:** `PATCH /api/v1/workforce/guards/applications/:id/approve`
  ```json
  {
    "employmentStatus": "ACTIVE",
    "notes": "NSCDC licence and guarantor verified by HR"
  }
  ```
* **Reject Guard Application:** `PATCH /api/v1/workforce/guards/applications/:id/reject`
  ```json
  {
    "reason": "NSCDC licence number could not be verified"
  }
  ```

#### 5. Issue Equipment & Record Returns
* **Issue Equipment:** `POST /api/v1/workforce/guards/:id/equipment`
  ```json
  {
    "itemName": "Motorola Walkie-Talkie T82",
    "serialNumber": "SN-RAD-2024-0991",
    "dateIssued": "2026-10-27T08:00:00.000Z",
    "notes": "Issued in good working condition with charger"
  }
  ```
* **Return Equipment:** `PATCH /api/v1/workforce/guards/:id/equipment/:equipmentId`
  *(Allowed `status` values: `ISSUED | RETURNED | DAMAGED | LOST`)*
  ```json
  {
    "status": "RETURNED",
    "dateReturned": "2026-10-27T18:00:00.000Z",
    "notes": "Minor scratch on antenna, functionally intact"
  }
  ```

#### 6. Record Training & Performance Scorecards
* **Add Training:** `POST /api/v1/workforce/guards/:id/trainings`
  ```json
  {
    "courseTitle": "Basic Fire Safety & Evacuation Procedures",
    "institution": "Lagos State Safety Commission",
    "certificationDate": "2025-06-10",
    "expiryDate": "2027-06-09",
    "certificateUrl": "https://cdn.ddsafe.ng/cert/fire-safety-99.pdf"
  }
  ```
* **Add Scorecard:** `POST /api/v1/workforce/guards/:id/scorecards`
  ```json
  {
    "reviewPeriod": "2026-Q3",
    "rating": 4.8,
    "attendanceScorePercent": 98.5,
    "incidentHandlingScorePercent": 95.0,
    "comments": "Exemplary conduct during North Gate perimeter incident.",
    "reviewerName": "Captain Aliu (Operations Supervisor)"
  }
  ```

---

### Phase 4: Service Catalog, Contracts & Sites (Steps 5–6)

#### 1. Service Catalog Management (Step 5, line 163)
* **Screen:** `Service Catalog & Pricing`
* **Create Category:** `POST /api/v1/services`
* **List Categories:** `GET /api/v1/services`
* *(Allowed `billingUnit` values: `PER_GUARD_PER_MONTH | PER_GUARD_PER_SHIFT | FIXED_MONTHLY`)*

```json
{
  "name": "Static 24/7 Gate Security",
  "code": "SRV-STATIC-247",
  "description": "Armed or unarmed perimeter and access control guard stationed 24/7",
  "billingUnit": "PER_GUARD_PER_MONTH",
  "unitPrice": 120000,
  "currency": "NGN"
}
```

---

#### 2. Create Estate Security Contract (Step 5)
* **Screen:** `Create Estate Contract`
* **Endpoint:** `POST /api/v1/contracts`
* **Get Details:** `GET /api/v1/contracts/:id`

**Request Body:**
```json
{
  "estateId": "estate-oderasafe",
  "contractReference": "CNT-ODERA-2026-001",
  "startDate": "2026-11-01T00:00:00.000Z",
  "endDate": "2027-10-31T23:59:59.000Z",
  "requiredGuardHeadcount": 20,
  "shiftPatterns": ["DAY_12HR", "NIGHT_12HR"],
  "securityPostRequirements": [
    { "postName": "Main Gate Access Post", "headcount": 4 },
    { "postName": "North Perimeter Gate", "headcount": 2 }
  ],
  "serviceLevelAgreements": {
    "minAttendanceRatePercent": 98.0,
    "incidentResponseTimeMinutes": 5,
    "patrolCoveragePercent": 95.0,
    "notes": "Immediate backup dispatch required if checkpoint scan delayed >15m"
  },
  "serviceCategoryIds": ["srv-001", "srv-002"],
  "agreedFee": 2450000,
  "currency": "NGN",
  "billingMethod": "PER_DEPLOYED_GUARD",
  "billingFrequency": "MONTHLY"
}
```

> **Important:** Creating a contract **DOES NOT** grant the PSC access to estate data. The Estate Admin must explicitly grant access in Step 7.

#### 3. Contract Renewal & Termination (Step 17)
* **Renew:** `PATCH /api/v1/contracts/:id/renew`
  ```json
  { "newEndDate": "2028-10-31T23:59:59.000Z", "revisedAgreedFee": 2700000 }
  ```
* **Terminate:** `PATCH /api/v1/contracts/:id/terminate`
  ```json
  { "terminationReason": "Contract term concluded by mutual agreement" }
  ```
  *(Termination automatically revokes active estate access grants immediately).*

---

#### 4. Estate Site Onboarding (Step 6)
* **Screen:** `Site Deployment Onboarding`
* **Endpoint:** `POST /api/v1/sites`

**Request Body:**
```json
{
  "estateId": "estate-oderasafe",
  "contractId": "contract-oderasafe-001",
  "siteName": "OderaSafe Estate Main Campus",
  "address": "1 Odera Close, Off Lekki-Epe Expressway, Lagos",
  "securityPosts": [
    {
      "postName": "Main Gate Access & Visitor Screening",
      "locationDescription": "North entrance near Boulevard intersection",
      "requiredGuardsPerShift": 2,
      "shiftPatterns": ["DAY_12HR", "NIGHT_12HR"]
    }
  ],
  "patrolRequirements": {
    "frequencyHours": 2,
    "mandatoryCheckpoints": [
      {
        "name": "CP-01 - Water Reservoir Tower",
        "qrOrNfcCode": "QR-RES-001",
        "locationDescription": "Mounted on utility post adjacent to reservoir tank",
        "gpsCoordinates": { "latitude": 6.5244, "longitude": 3.3792 }
      }
    ],
    "notes": "Guards must scan each checkpoint in sequential order"
  },
  "incidentEscalation": {
    "primaryContactName": "Chief Security Officer Aliu",
    "primaryContactPhone": "+2348031112222",
    "notifyEstateAdminImmediately": true,
    "notes": "For Level 3 incidents, contact local DPO at Area F police station"
  }
}
```

---

### Phase 5: Estate Admin Access Grant & Revocation (Steps 7 & 18)

*These endpoints are typically invoked from the **Estate Admin Portal** (DDSafe Hub)*

#### 1. Grant PSC Access to Estate (Step 7)
* **Endpoint:** `POST /api/v1/estates/:estateId/grants`
* **Access:** Requires `ESTATE_ADMIN` role

```json
{
  "pscId": "psc-secureforce-001",
  "contractId": "contract-oderasafe-001",
  "scopes": ["GUARDS", "PATROL", "INCIDENTS", "SOS_LOCATION"],
  "expiresAt": "2027-10-31T23:59:59.000Z"
}
```

#### 2. Revoke Grant (Step 17)
* **Endpoint:** `PATCH /api/v1/estates/:estateId/grants/:grantId/revoke`
```json
{ "reason": "Contract terminated or security audit violation" }
```

#### 3. Estate Access Audit Trail (Step 18)
* **Endpoint:** `GET /api/v1/estates/:estateId/audit-trail?accessResult=ALLOWED`
* Shows exact audit records: who accessed what resource, timestamp, and allowed/denied outcome.

---

### Phase 6: Authorized Client Portfolio & Master Roster (Steps 8–9)

#### 1. View Client Portfolio (Step 8)
* **Screen:** `Client Portfolio Dashboard`
* **Endpoint:** `GET /api/v1/portfolio`
* Returns only estates where an **ACTIVE, UNEXPIRED grant** is held. Estates with expired or revoked grants are excluded.

#### 2. Allocate Guard to Shift (Step 9)
* **Screen:** `Master Roster Scheduling Grid`
* **Endpoint:** `POST /api/v1/roster/shifts`

```json
{
  "estateId": "estate-oderasafe",
  "siteId": "site-oderasafe-001",
  "contractId": "contract-oderasafe-001",
  "postId": "post-01",
  "postName": "Main Gate Access Post",
  "guardId": "guard-seed-001",
  "shiftStartTime": "2026-11-15T06:00:00.000Z",
  "shiftEndTime": "2026-11-15T18:00:00.000Z",
  "notes": "Armed perimeter cover"
}
```

> **Double-Booking Collision Detection (409 Conflict):**  
> If the guard is already booked on an overlapping shift across ANY estate, the backend throws:
> ```json
> {
>   "statusCode": 409,
>   "message": "Guard is already scheduled for an overlapping shift on post Main Gate Access Post (06:00 - 18:00)"
> }
> ```
> Catch `409` in your UI and show a collision conflict modal.

#### 3. Publish Master Roster (Step 9)
* **Screen:** `Publish Roster Button`
* **Endpoint:** `POST /api/v1/roster/publish`
```json
{
  "estateId": "estate-oderasafe",
  "siteId": "site-oderasafe-001",
  "startDate": "2026-11-15T00:00:00.000Z",
  "endDate": "2026-11-21T23:59:59.000Z"
}
```

#### 4. Roster Auto-Generator & Attendance Excuse Toggle
* **Preview Auto-Generated Roster:** `POST /api/v1/roster/auto-generate/preview`
* **Apply Auto-Generated Roster:** `POST /api/v1/roster/auto-generate/apply`
```json
{
  "estateId": "estate-oderasafe",
  "siteId": "site-oderasafe-main",
  "contractId": "contract-oderasafe-001",
  "startDate": "2026-11-15T00:00:00.000Z",
  "endDate": "2026-11-21T23:59:59.000Z",
  "shiftPatterns": ["DAY_12HR", "NIGHT_12HR"],
  "guardIds": ["guard-001"],
  "maxConsecutiveDays": 6
}
```
  - `preview` returns `{ totalRequiredSlots, proposedCount, uncoveredSlotsCount, proposedShifts, uncoveredSlots }` without persisting.
  - `apply` persists non-overlapping assignments and returns `{ createdCount, skippedCount, uncoveredSlotsCount, createdShifts, uncoveredSlots, warnings }`.
* **Mark Absence as Excused or Unexcused:** `PATCH /api/v1/roster/shifts/:id/attendance-excuse`
  *(Allowed `absenceType` values: `EXCUSED | UNEXCUSED`)*
```json
{
  "absenceType": "EXCUSED",
  "excuseReason": "Verified hospital medical report submitted to HR",
  "documentUrl": "https://cdn.ddsafe.ng/excuses/med-cert-001.pdf"
}
```

---

### Phase 7: Live Cross-Estate Operations, Patrol GPS, SOS & Standby Pool (Steps 11–13)

#### 1. Cross-Estate Operations Live Feed (Step 11)
* **Screen:** `Supreme Guard Live Operations Console`
* **Endpoint:** `GET /api/v1/operations/cross-estate`
* **Access:** Requires `SUPREME_GUARD` role
* Returns real-time aggregate data across all authorized estates:
  - Total active deployed guards
  - Live attendance compliance %
  - Patrol checkpoint completion %
  - Active SOS alerts and open incidents
  - Coverage gaps / unattended beats

#### 1b. Patrol GPS Switch & Live Guard Positions
* **Get Per-Estate GPS Switches:** `GET /api/v1/patrols/gps-switch?estateId=estate-oderasafe`
* **Toggle Per-Estate GPS Switch:** `PATCH /api/v1/patrols/gps-switch`
```json
{
  "estateId": "estate-oderasafe",
  "gpsTrackingEnabled": true,
  "geofenceRadiusMeters": 100,
  "pingIntervalSeconds": 30,
  "reason": "Enabled for night perimeter patrol verification"
}
```
* **Ingest Guard Live GPS Coordinates:** `POST /api/v1/patrols/live-positions`
```json
{
  "estateId": "estate-oderasafe",
  "guardId": "guard-001",
  "latitude": 6.5244,
  "longitude": 3.3792,
  "speed": 1.4,
  "heading": 180,
  "batteryLevel": 84,
  "recordedAt": "2026-11-15T22:15:00.000Z"
}
```
  *(Returns `400 Bad Request` if GPS tracking is toggled off for that estate).*
* **Fetch Live Guard Positions Feed:** `GET /api/v1/patrols/live-positions?estateId=estate-oderasafe`
  - Returns `[{ estateId, estateName, gpsTrackingEnabled, geofenceRadiusMeters, pingIntervalSeconds, guards: [{ guardId, latitude, longitude, speed, heading, batteryLevel, recordedAt }] }]`.

---

#### 2. Report Incident & Emergency Guard SOS (Step 12)
* **Report Incident:** `POST /api/v1/incidents`
  ```json
  {
    "estateId": "estate-oderasafe",
    "title": "Trespass attempt along North fence",
    "description": "Suspicious male attempted climbing fence near Water Tower",
    "severity": "HIGH",
    "locationDescription": "North Perimeter, Sector 3",
    "gpsCoordinates": { "latitude": 6.5244, "longitude": 3.3792 },
    "evidencePhotos": ["https://cdn.ddsafe.ng/incidents/fence-cut.jpg"]
  }
  ```

* **Trigger Emergency Guard SOS (Distress Button):** `POST /api/v1/incidents/sos`
  ```json
  {
    "estateId": "estate-oderasafe",
    "guardId": "guard-seed-001",
    "locationDescription": "North Gate Post",
    "gpsCoordinates": { "latitude": 6.5244, "longitude": 3.3792 },
    "distressNotes": "Under active physical assault by intruders"
  }
  ```
  *(Instantly sets severity to `CRITICAL`, notifies Supreme Guard console, and generates an emergency incident).*

* **Acknowledge SOS:** `PATCH /api/v1/incidents/:id/acknowledge`
* **Dispatch Backup Guard:** `POST /api/v1/incidents/:id/dispatch`
  ```json
  {
    "backupGuardId": "guard-seed-002",
    "dispatchNotes": "Motorized rapid response unit dispatched"
  }
  ```
* **Resolve Incident:** `PATCH /api/v1/incidents/:id/resolve`
  ```json
  { "resolutionNotes": "Intruders apprehended and handed to local police" }
  ```

---

#### 3. Standby Pool & Rapid Replacement (Step 13)
* **Screen:** `Standby Pool / Gap Dispatch`
* **Find Available Standby Guards:**  
  `GET /api/v1/standby-pool?shiftStartTime=2026-11-15T06:00:00.000Z&shiftEndTime=2026-11-15T18:00:00.000Z`
* **Rapid Replacement Dispatch:** `POST /api/v1/standby-pool/dispatch-replacement`
  ```json
  {
    "uncoveredAssignmentId": "shift-assignment-102",
    "replacementGuardId": "guard-standby-005",
    "replacementNotes": "Dispatched to cover no-show at North Gate"
  }
  ```

---

### Phase 7b: Estate Access Requests, Site Details Sync & Supreme Guard SOS Backup Inbox

> **Important Architecture Update:** Guards trigger SOS directly in the **Estate app / Estate API** (`POST /_dds8/v1/sos/guard` with optional `requestBackup: true`, or `POST /_dds8/v1/sos/:incidentId/request-backup` later). `POST /api/v1/incidents/sos` on the PSC backend is deprecated (`LEGACY_PSC_SOS_ENABLED=false`).

#### 1. Submit Estate Access Request (`PSC_SUPER_ADMIN` / `PSC_ADMIN`)
* **Screen:** `Estate Onboarding -> Request Access`
* **Endpoint:** `POST /api/v1/psc/access-requests` (alias: `POST /api/v1/psc/sos/access-requests`)
  ```json
  {
    "estateId": "estate-oderasafe",
    "contractId": "contract-oderasafe-001",
    "requestedScopes": ["sos_location", "incidents"],
    "note": "Requesting SOS location and incident context for rapid backup dispatch."
  }
  ```
* Request starts in `PENDING` status and does **not** grant SOS data access until the Estate Admin approves a grant containing `SOS_LOCATION`.
* **List Requests:** `GET /api/v1/psc/access-requests?estateId=estate-oderasafe`
* **List Active Grants (Read-Only):** `GET /api/v1/psc/access-grants?estateId=estate-oderasafe`

#### 2. Sync Operational Site Details (`PSC_SUPER_ADMIN` / `PSC_ADMIN`)
* **Endpoint:** `POST /api/v1/psc/site-details`
  ```json
  {
    "siteId": "site-oderasafe-main"
  }
  ```
* **List Synchronized Site Details:** `GET /api/v1/psc/site-details?estateId=estate-oderasafe`

#### 3. PSC SOS Backup Inbox (`SUPREME_GUARD`, `PSC_SUPER_ADMIN` & `PSC_ADMIN` read-only; `SUPREME_GUARD` action)
* **Screen:** `Supreme Guard -> SOS Backup Inbox` / `Operations & Notifications -> SOS Inbox`
* **Polling Guidance:** Poll `GET /api/v1/psc/sos/inbox` every **10–15 seconds** while the Operations Console is open.
* **List Inbox (`SUPREME_GUARD`, `PSC_SUPER_ADMIN`, `PSC_ADMIN`):** `GET /api/v1/psc/sos/inbox?status=PENDING`
* **Get Single Item (`SUPREME_GUARD`, `PSC_SUPER_ADMIN`, `PSC_ADMIN`):** `GET /api/v1/psc/sos/inbox/:itemId`
  - Every read re-verifies the PSC company, user membership, and estate grant expiry/revocation.
  - `location` is returned only when the grant includes `SOS_LOCATION`.
  - `relatedIncident` is returned **only** when the grant also includes `INCIDENTS`.
* **Acknowledge Request (`SUPREME_GUARD` only):** `POST /api/v1/psc/sos/inbox/:itemId/acknowledge`
  ```json
  {
    "note": "Supreme Guard console acknowledged request; verifying nearest patrol unit."
  }
  ```
* **Record Backup Dispatch / Coordination (`SUPREME_GUARD` only):** `POST /api/v1/psc/sos/inbox/:itemId/dispatch`
  ```json
  {
    "backupGuardId": "guard-001",
    "note": "Patrol team dispatched to North Gate (ETA 4 mins)"
  }
  ```
  *(If `backupGuardId` is provided, the PSC backend enforces guard deployment eligibility before recording the dispatch).*

---

### Phase 8: Site Audits, Client Reports & Billing Invoices (Steps 14–16)

#### 1. Site Audits & Corrective Actions (Step 14)
* **Screen:** `Site Audits`
* **Create Audit:** `POST /api/v1/audits`
  ```json
  {
    "estateId": "estate-oderasafe",
    "siteId": "site-oderasafe-001",
    "auditPeriod": "2026-October",
    "attendanceScorePercent": 98.5,
    "patrolComplianceScorePercent": 95.0,
    "findings": "Perimeter guards alert; minor fence gap identified at Sector 2",
    "evidencePhotoUrls": ["https://cdn.ddsafe.ng/audits/gap.jpg"],
    "outcome": "ACTION_REQUIRED",
    "correctiveActions": [
      {
        "description": "Weld damaged chainlink section",
        "assignedToName": "Supervisor Aliu",
        "deadline": "2026-11-20T18:00:00.000Z"
      }
    ]
  }
  ```
* **Update Corrective Action Item:** `PATCH /api/v1/audits/:id/actions/:actionId`
  ```json
  { "status": "RESOLVED", "resolutionNotes": "Fence section reinforced with razor wire" }
  ```

---

#### 2. Estate Client Service Report (Step 15)
* **Screen:** `Client Service Reports`
* **Generate Report:** `POST /api/v1/reports/generate`
  ```json
  {
    "estateId": "estate-oderasafe",
    "reportingPeriod": "October 2026",
    "startDate": "2026-10-01T00:00:00.000Z",
    "endDate": "2026-10-31T23:59:59.000Z",
    "executiveSummary": "Zero perimeter breaches; 98.5% attendance compliance achieved."
  }
  ```
* **Publish to Client Portal:** `PATCH /api/v1/reports/:id/publish`
  *(Makes the report visible to the Estate Admin in their DDSafe Hub dashboard).*

---

#### 3. Invoice Generation & Paystack Checkout (Step 16)
* **Screen:** `Contracts & Billing -> Invoices`
* **Generate Monthly Invoice:** `POST /api/v1/billing/invoices`
  ```json
  {
    "estateId": "estate-oderasafe",
    "contractId": "contract-oderasafe-001",
    "billingPeriod": "2026-11",
    "adjustmentAmount": 0,
    "dueDate": "2026-11-25T23:59:59.000Z"
  }
  ```
  *(Backend automatically applies 7.5% VAT and prevents duplicate invoices for the same cycle. Pass `"asDraft": true` to create a `DRAFT` invoice for two-person approval).*
* **Two-Person Invoice Approval Workflow (Optional for Drafts):**
  * Submit draft: `PATCH /api/v1/billing/invoices/:id/submit` (`{ "notes"?: "..." }`)
  * Approve submitted invoice (different user required): `PATCH /api/v1/billing/invoices/:id/approve` (`{ "notes"?: "..." }`)
  * Issue approved invoice: `PATCH /api/v1/billing/invoices/:id/issue` (`{ "notes"?: "..." }`)

* **Initialize Paystack Checkout for Invoice:**  
  `POST /api/v1/billing/invoices/:id/initialize-payment`
  ```json
  {
    "email": "billing@oderasafe.ng",
    "callbackUrl": "https://psc.ddsafe.ng/billing/receipt"
  }
  ```
* **Verify Paystack Payment:**  
  `GET /api/v1/billing/invoices/:id/verify-payment/:reference`
* **Record Direct / Bank Transfer Payment:**  
  `PATCH /api/v1/billing/invoices/:id/payment`
  ```json
  {
    "amount": 2633750,
    "paymentMethod": "BANK_TRANSFER",
    "paymentReference": "TRX-FBN-20261115-9944",
    "notes": "Paid in full via corporate treasury transfer"
  }
  ```

---

### Phase 9: D-Degree Platform Admin Console

*Endpoints reserved for platform engineers with `D_DEGREE_INTERNAL_ADMIN` role:*
* **Trigger QoreID CAC Verification:** `POST /api/v1/admin/psc/:id/verify-cac`
* **Manual Verification Override:** `PATCH /api/v1/admin/psc/:id/verify-override`
  ```json
  { "status": "VERIFIED" }
  ```
* **Suspend / Unsuspend PSC:** `PATCH /api/v1/admin/psc/:id/suspend`
  ```json
  { "suspended": true }
  ```

---

## 6. Ready-to-Use Frontend API Client (TypeScript + Axios)

Save this file as `src/services/apiClient.ts` in your frontend project:

```typescript
import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api/v1';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 20000,
});

// 1. Request Interceptor: Injects Bearer Token
apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('ddsafe_access_token');
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

// 2. Response Interceptor: Silent Refresh on 401 Unauthorized
let isRefreshing = false;
let failedQueue: Array<{ resolve: (token: string) => void; reject: (err: any) => void }> = [];

const processQueue = (error: any, token: string | null = null) => {
  failedQueue.forEach((promise) => {
    if (error) promise.reject(error);
    else promise.resolve(token!);
  });
  failedQueue = [];
};

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

    if (error.response?.status === 401 && !originalRequest._retry) {
      if (originalRequest.url?.includes('/auth/login') || originalRequest.url?.includes('/auth/refresh')) {
        return Promise.reject(error);
      }

      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        }).then((token) => {
          originalRequest.headers.Authorization = `Bearer ${token}`;
          return apiClient(originalRequest);
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      const refreshToken = localStorage.getItem('ddsafe_refresh_token');
      if (!refreshToken) {
        isRefreshing = false;
        if (typeof window !== 'undefined') window.location.href = '/login';
        return Promise.reject(error);
      }

      try {
        const { data } = await axios.post(`${API_BASE_URL}/auth/refresh`, { refreshToken });
        const newAccessToken = data.data.accessToken;
        const newRefreshToken = data.data.refreshToken;

        localStorage.setItem('ddsafe_access_token', newAccessToken);
        if (newRefreshToken) localStorage.setItem('ddsafe_refresh_token', newRefreshToken);

        processQueue(null, newAccessToken);
        originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
        return apiClient(originalRequest);
      } catch (refreshErr) {
        processQueue(refreshErr, null);
        localStorage.removeItem('ddsafe_access_token');
        localStorage.removeItem('ddsafe_refresh_token');
        if (typeof window !== 'undefined') window.location.href = '/login';
        return Promise.reject(refreshErr);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);
```

---

## 7. Paystack Payment Gateway Integration (Web / Mobile)

### Option A: Paystack Inline Popup (Recommended for Web)
Install the official Paystack inline package:
```bash
npm install @paystack/inline-js
```

In your React/Next.js checkout component:
```typescript
import PaystackPop from '@paystack/inline-js';
import { apiClient } from '@/services/apiClient';

export async function handlePaystackCheckout(invoiceId: string, email: string) {
  // 1. Initialize with your backend
  const { data } = await apiClient.post(`/billing/invoices/${invoiceId}/initialize-payment`, {
    email,
  });

  const { accessCode, reference } = data.data;

  // 2. Open Paystack Inline Modal
  const paystack = new PaystackPop();
  paystack.resumeTransaction(accessCode, {
    onSuccess: async (transaction: any) => {
      // 3. Verify on your backend
      const verifyRes = await apiClient.get(
        `/billing/invoices/${invoiceId}/verify-payment/${reference}`
      );
      if (verifyRes.data.data.status === 'success') {
        alert('Payment confirmed successfully!');
        window.location.reload();
      }
    },
    onCancel: () => {
      console.log('Customer cancelled payment popup');
    },
  });
}
```

### Option B: Direct Redirect Flow (Mobile / External Tab)
If you prefer redirecting to the hosted Paystack checkout page:
1. Call `/billing/invoices/:id/initialize-payment` with `callbackUrl`.
2. Redirect user: `window.location.href = data.data.authorizationUrl`.
3. In your `callbackUrl` page, grab `?reference=...` from the query string and call `GET /billing/invoices/:id/verify-payment/:reference`.

---

## 8. Critical Business Rules & Common Pitfalls

| # | Rule / Gotcha | Correct Behavior | Error if Violated |
|---|---|---|---|
| **1** | **3-Estate Multi-Site Rule** | PSC must have at least 3 qualifying estate associations to activate multi-site features. | `400 Bad Request` or `eligibleForMultiSite: false` |
| **2** | **Contract ≠ Operational Access** | Creating a contract does NOT grant data access. The Estate Admin must explicitly issue an access grant (`/estates/:id/grants`). | `403 Forbidden` (`No active access grant found`) |
| **3** | **Blacklisted Resources** | PSCs are permanently forbidden from reading `/wallet`, `/levies`, `/community/*`, or `/kyc`. | `403 Forbidden` + high-severity audit logged |
| **4** | **Double-Booking Collisions** | A guard cannot be assigned to two overlapping shifts on any estate. | `409 Conflict` |
| **5** | **Tenant Parameter Tampering** | Do not specify `pscId` of another company in query/body. The backend matches against your JWT. | `403 Forbidden` (`Cross-tenant access denied`) |
| **6** | **Expired / Unvetted Guards** | Guards with expired NSCDC licences or unvetted status cannot be assigned to shifts. | `GET /workforce/guards/ineligible` returns them |
| **7** | **Instant Revocation on Termination** | When a contract is terminated (`PATCH /contracts/:id/terminate`), all estate grants are immediately revoked. | Operational routes for that estate return `403` |

---

## 9. Phase 10 — Extended HR, Payroll, Armory, NDPA 2023, SLA, Uploads, Client CRM & RBAC

> **Live Swagger / OpenAPI Spec on Render:** All Phase 10 DTOs and response schemas are exported in `./openapi.json` and served live at `/api/docs` and `/api/docs-json` (enabled in production when `ENABLE_SWAGGER_IN_PROD=true` is set in Render environment variables).

### Role-Based Access Control (RBAC) Matrix for Specialized Roles

| Role | Confirmed Permitted Endpoints |
|---|---|
| `INSPECTOR` | `GET /psc/:id`, `GET /portfolio`, `GET /sites`, `GET /sites/:id`, `GET /workforce/guards`, `GET /workforce/guards/:id`, `GET /contracts`, `GET /contracts/expiring`, `GET /contracts/:id`, `POST / GET / PATCH /audits*`, `GET / POST / PATCH /psc/inspector-feedback*`, `GET /psc/firearms*`, `POST /psc/firearms/inspections`, `GET /psc/sla*`, `GET / POST /psc/sla-breaches*`, `GET /psc/ndpa/checklist`, `GET /psc/estates*`, `GET /psc/client-ratings`, `GET /patrols/gps-switch`, `GET /patrols/live-positions`, `GET /roster/shifts*` |
| `HR_MANAGER` | `GET /psc/:id`, `POST / GET / PATCH /workforce/guards*` (including `applications`, `approve`, `reject`, `equipment`, `trainings`, `scorecards`), `GET /contracts`, `GET /contracts/expiring`, `GET /contracts/:id`, `GET /sites`, `GET /sites/:id`, `GET / POST / PATCH /psc/candidates*`, `GET / POST / PATCH /psc/leaves*`, `GET / POST / PATCH /psc/overtime*`, `GET / POST / PATCH /psc/welfare*`, `GET /psc/payroll/runs*`, `GET /psc/payroll/payslips*`, `GET /psc/ndpa/checklist`, `GET /roster/shifts*`, `PATCH /roster/shifts/:id/attendance-excuse` |
| `FINANCE_MANAGER` | `GET /psc/:id`, `GET / POST / PATCH /billing/invoices*`, `GET /billing/transactions`, `GET /workforce/guards`, `GET /workforce/guards/:id`, `GET / POST / PATCH /psc/payroll*` (runs, calculate, approve, mark-paid, payslips, bank-export, paye/pension ledgers, remit), `POST / GET /contracts*`, `POST / GET / PATCH / DELETE /services*`, `GET /portfolio`, `GET / POST /psc/overtime*` (list, approve, reject), `GET /psc/clients` |

> **Client Portal (`ESTATE_ADMIN`) Scope Note:** `ESTATE_ADMIN` tokens remain strictly estate-scoped and cannot call `/api/v1/psc/:id` or internal PSC-wide endpoints (`/roster/shifts`, `/workforce/guards`, `/incidents`, `/billing/invoices`, `PATCH /contracts/:id/terminate`). Use the estate-scoped endpoints under `/api/v1/client/*` and `POST /api/v1/contracts/:id/request-termination` (plus `GET /psc/sla*`, `GET /psc/sla-breaches*`, `GET / POST /psc/client-ratings`, and `GET /estates/:estateId/audit-trail`).

---

### Authentication & Role Accounts (`INSPECTOR`, `HR_MANAGER`, `FINANCE_MANAGER`)
- `POST /auth/change-password` — `{ currentPassword, newPassword }` (`newPassword`: 12–128 chars).
- `POST /auth/logout` — `{ refreshToken?, allDevices?: boolean }`.
- `GET / POST /psc/inspectors`, `PATCH /psc/inspectors/:id`
- `GET / POST /psc/hr-users`, `PATCH /psc/hr-users/:id`
- `GET / POST /psc/finance-users`, `PATCH /psc/finance-users/:id`
  - **Create Payload (`CreateRoleAccountDto`):**
    ```json
    {
      "fullName": "Inspector Kunle Adewale",
      "email": "inspector.kunle@secureforce.ng",
      "phone": "+2348035551234",
      "jobTitle": "Senior Field Inspector",
      "assignedSiteIds": ["site-oderasafe-main"],
      "department": "Field Operations",
      "password": "InspectorPass#2026"
    }
    ```
  - **Update Payload (`UpdateRoleAccountDto`):** `{ fullName?, phone?, jobTitle?, assignedSiteIds?: string[], department?, isActive?: boolean }`.

### Multipart File Uploads (Cloudflare R2 + Local Fallback)
- `POST /psc/uploads` & `POST /uploads` — `multipart/form-data` (`file`, `category`: `LOGO | COMPLIANCE_DOC | LICENCE | CERTIFICATE | AUDIT_EVIDENCE | INCIDENT_EVIDENCE | WELFARE | FIREARM | CANDIDATE_CV | GENERAL`).
- `POST /psc/uploads/batch` & `POST /uploads/batch` — Upload up to 10 evidence files (`files[]`).
- `POST /psc/uploads/presign` — Generate presigned `PUT` URL when Cloudflare R2 is configured.

### Recruitment (`POST / GET / PATCH /psc/candidates`)
- **Stage Enum (`CandidateStage`):** `APPLIED | SCREENING | PHYSICAL_APTITUDE | INTERVIEW | VETTING_NIN | GUARANTOR_CHECK | MEDICAL_CLEARANCE | OFFERED | HIRED | REJECTED | WITHDRAWN`
- **Create Candidate (`POST /psc/candidates`):**
  ```json
  {
    "firstName": "Tunde",
    "lastName": "Bakare",
    "email": "tunde.bakare@example.com",
    "phone": "+2348051112233",
    "address": "18 Allen Avenue, Ikeja, Lagos",
    "dateOfBirth": "1994-05-12",
    "gender": "MALE",
    "stateOfOrigin": "Ogun",
    "ninNumber": "12345678901",
    "ninVerified": false,
    "appliedPosition": "Armed Guard / Gate Patrol Officer",
    "source": "Referral",
    "cvDocumentUrl": "/api/v1/uploads/files/cv-tunde.pdf",
    "certificateUrls": [],
    "guarantorDetails": {
      "fullName": "Chief Ibrahim Musa",
      "phone": "+2348034445566",
      "email": "ibrahim.musa@example.com",
      "address": "15 Admiralty Way, Lekki, Lagos",
      "relationship": "Uncle"
    }
  }
  ```
- **Update Candidate (`PATCH /psc/candidates/:id`):** `{ firstName?, lastName?, email?, phone?, address?, ninNumber?, ninVerified?, interviewScore?, medicalFitStatus?, cvDocumentUrl?, certificateUrls?, guarantorDetails? }`.
- **Move Stage (`PATCH /psc/candidates/:id/stage`):** `{ "toStage": "VETTING_NIN", "notes": "...", "rejectionReason": "..." }`.
- **Hire / Convert to Guard (`POST /psc/candidates/:id/hire` or `/convert-to-guard`):**
  ```json
  {
    "employeeReferenceNumber": "EMP-SF-0101",
    "licenceNumber": "NSCDC/GRD/2026/90123",
    "issuingAuthority": "Nigeria Security and Civil Defence Corps (NSCDC)",
    "licenceIssueDate": "2026-01-10",
    "licenceExpiryDate": "2028-01-09",
    "basicSalary": 90000,
    "housingAllowance": 15000,
    "transportAllowance": 10000,
    "bankName": "Access Bank",
    "bankCode": "044",
    "accountNumber": "0123456789"
  }
  ```

### Leaves (`GET / POST /psc/leaves`)
- **Enums:** `LeaveType`: `ANNUAL | SICK | COMPASSIONATE | MATERNITY | PATERNITY | UNPAID | STUDY`; `ApprovalStatus`: `PENDING | APPROVED | REJECTED | CANCELLED`.
- **Create Leave (`POST /psc/leaves`):**
  ```json
  {
    "guardId": "guard-001",
    "leaveType": "ANNUAL",
    "startDate": "2026-11-01",
    "endDate": "2026-11-03",
    "isPaid": true,
    "reason": "Annual family rest leave",
    "supportingDocumentUrl": "/api/v1/uploads/files/leave-doc.pdf"
  }
  ```
- **Balances:** `GET /psc/leaves/balances/:guardId`
- **Approve / Reject / Cancel (`PATCH /psc/leaves/:id/(approve|reject|cancel)`):** `{ "reviewNotes": "Approved with relief guard assigned" }`.

### Overtime (`GET / POST /psc/overtime`)
- **Status Enum (`ApprovalStatus`):** `PENDING | APPROVED | REJECTED | CANCELLED`.
- **Log Overtime (`POST /psc/overtime`):**
  ```json
  {
    "guardId": "guard-001",
    "estateId": "estate-oderasafe",
    "siteId": "site-oderasafe-main",
    "rosterShiftId": "shift-001",
    "workDate": "2026-11-05",
    "hoursWorked": 4,
    "rateMultiplier": 1.5,
    "hourlyBaseRate": 600,
    "reason": "Extended post cover due to relief delay"
  }
  ```
- **Approve / Reject (`PATCH /psc/overtime/:id/(approve|reject)`):** `{ "reviewNotes": "Verified against gate logbook" }`.

### Guard Welfare & Medicals (`/psc/welfare/*`)
- **Summary:** `GET /psc/welfare/summary`
- **Medical Incidents (`GET / POST /psc/welfare/medical-incidents`, `GET / PATCH /psc/welfare/medical-incidents/:id`):**
  - **Enums:** `MedicalSeverity`: `LOW | MEDIUM | HIGH | CRITICAL`; `FitnessToReturn`: `FIT | LIGHT_DUTY | UNFIT_ON_RECOVERY`; `HmoClaimStatus`: `NOT_FILED | CLAIM_SUBMITTED | APPROVED | REIMBURSED`; `MedicalCaseStatus`: `OPEN | UNDER_TREATMENT | RECOVERED | CLOSED`.
  - **Create:** `{ guardId, estateId?, siteId?, occurredAt, injuryOrCondition, severity, isDutyRelated?, facilityName?, treatmentSummary, daysOffRecommended?, fitnessToReturn?, hmoOrInsuranceStatus?, medicalCostAmount?, documentUrl?, evidencePhotoUrls? }`.
  - **Update:** `{ fitnessToReturn?, hmoOrInsuranceStatus?, status?, treatmentSummary?, medicalCostAmount?, documentUrl? }`.
- **Welfare Complaints (`GET / POST /psc/welfare/complaints`, `GET / PATCH /psc/welfare/complaints/:id`):**
  - **Enums:** `ComplaintCategory`: `ALLOWANCE_PAYROLL | UNIFORM_EQUIPMENT | HARASSMENT_CONDUCT | POST_CONDITIONS | SHIFT_FATIGUE | HEALTH_HMO | OTHER`; `ComplaintPriority`: `LOW | MEDIUM | HIGH | URGENT`; `ComplaintStatus`: `OPEN | IN_REVIEW | RESOLVED | ESCALATED | CLOSED`.
  - **Create:** `{ guardId?, isAnonymous?, category, priority?, subject, description, evidencePhotoUrls? }`.
  - **Update:** `{ status?, priority?, assignedToUserId?, resolutionNotes? }`.

### Nigerian Statutory Payroll (`YYYY-MM`, `/psc/payroll/*`)
- **Status Enum (`PayrollRunStatus`):** `DRAFT | CALCULATED | PENDING_APPROVAL | APPROVED | PAID | CANCELLED`
- **Create Run (`POST /psc/payroll/runs`):**
  ```json
  {
    "period": "2026-11",
    "applyNhf": false,
    "adjustments": [
      { "guardId": "guard-001", "bonusAmount": 10000, "otherDeductions": 2500 }
    ]
  }
  ```
- **Calculate (`POST /psc/payroll/runs/:id/calculate`):** `{ "applyNhf": false, "adjustments": [...] }`
- **Approve:** `PATCH /psc/payroll/runs/:id/approve`
- **Mark Paid (`PATCH /psc/payroll/runs/:id/mark-paid`):** `{ "paymentBatchRef": "NIBSS-BATCH-202611-001" }`
- **Reopen (`PATCH /psc/payroll/runs/:id/reopen`):** `{ "reason": "Correction required before disbursement" }` (reopens `APPROVED` or `PAID` run back to `CALCULATED` with audit reason)
- **Payslips:** `GET /psc/payroll/runs/:id/payslips`, `GET /psc/payroll/payslips/:payslipId`
- **Bank Schedule Export:** `GET /psc/payroll/runs/:id/bank-export?format=csv|json`
- **Statutory Ledgers & Remittance:** `GET /psc/payroll/ledgers/paye`, `GET /psc/payroll/ledgers/pension`, `PATCH /psc/payroll/ledgers/:id/remit` with `{ "remittanceReference": "REM-LIRS-202611-8841", "receiptDocumentUrl": "..." }`.

### Firearms & Armory (`/psc/firearms/*`)
- **Enums:** `WeaponType`: `PUMP_ACTION | RIFLE | PISTOL | SHOTGUN | OTHER`; `FirearmStatus`: `IN_ARMORY | ISSUED | UNDER_MAINTENANCE | DECOMMISSIONED | LOST_REPORTED`; `AmmunitionMovementType`: `RESTOCK | ISSUE | RETURN | EXPENDED | AUDIT_ADJUSTMENT`; `FirearmCondition`: `SERVICEABLE | NEEDS_CLEANING | DEFECTIVE`.
- **Register Firearm (`POST /psc/firearms`):** `{ serialNumber, make, model, weaponType, calibre, permitNumber, issuingAuthority?, permitExpiryDate, certificateUrl?, armoryLocation }`
- **Update Firearm (`PATCH /psc/firearms/:id`):** `{ status?, permitNumber?, permitExpiryDate?, certificateUrl?, armoryLocation? }`
- **Issue (`POST /psc/firearms/:id/issue`):** `{ guardId, estateId, siteId?, roundsIssued?, conditionOnAction, notes? }`
- **Return (`POST /psc/firearms/:id/return`):** `{ roundsReturned?, roundsExpended?, conditionOnAction, notes? }`
- **Ammunition (`GET /psc/firearms/ammunition`, `POST /psc/firearms/ammunition/movements`):** `{ calibre, armoryLocation, movementType, quantity, reorderThreshold?, lotNumber?, notes? }`
- **Inspections (`GET / POST /psc/firearms/inspections`, `POST /psc/firearms/:id/inspections`):** `{ firearmId?, inspectionDate?, condition, serialVerified, safetyMechanismPassed, barrelClearPassed, findings, evidencePhotoUrls?, nextInspectionDue? }`

### Standalone SLA Policies & Breaches (`/psc/sla`, `/psc/sla-breaches`)
- **Enums:** `SlaMetricType`: `ATTENDANCE | INCIDENT_RESPONSE | PATROL_COVERAGE | UNCOVERED_SHIFT | AUDIT_NON_COMPLIANCE`; `SlaBreachSeverity`: `MINOR | MAJOR | CRITICAL`; `SlaBreachStatus`: `OPEN | ACKNOWLEDGED | REMEDIATED | WAIVED | PENALTY_APPLIED`.
- **Upsert Policy (`PUT /psc/sla/:contractId`):** `{ minAttendanceRatePercent, incidentResponseTimeMinutes, patrolCoveragePercent, maxReliefDispatchMinutes?, penaltyRatePercent?, notes? }`
- **Patch Policy (`PATCH /psc/sla/:id`):** Partial fields of policy above.
- **Record Breach (`POST /psc/sla-breaches`):** `{ estateId, contractId, metricType, severity, targetThreshold, actualMeasuredValue, occurredAt?, description, penaltyAmount? }`
- **Evaluate Breaches:** `POST /psc/sla-breaches/evaluate`
- **Update Breach (`PATCH /psc/sla-breaches/:id`):** `{ status?, rootCause?, correctiveAction?, penaltyAmount? }`

### NDPA 2023 Data Protection Suite (`/psc/ndpa/*`, `/psc/ndpa-access-log`)
- **Enums:** `NdpaChecklistStatus`: `COMPLIANT | IN_PROGRESS | NON_COMPLIANT | NOT_APPLICABLE`; `PostTerminationAction`: `ARCHIVE_ENCRYPTED | ANONYMIZE | PURGE_AFTER_GRACE_PERIOD`; `NdpaBreachSeverity`: `LOW | MEDIUM | HIGH | CRITICAL`; `NdpaBreachStatus`: `OPEN | CONTAINED | REPORTED_TO_NDPC | CLOSED`.
- **Checklist:** `GET /psc/ndpa/checklist`, `PATCH /psc/ndpa/checklist/:itemKey` with `{ status, evidenceDocumentUrl?, dpoNotes?, nextReviewDue? }`.
- **Retention:** `GET /psc/ndpa/retention`, `GET / PUT /psc/ndpa/retention/:estateId` with `{ rosterLogsRetentionDays?, incidentLogsRetentionDays?, auditEvidenceRetentionDays?, postTerminationAction?, gracePeriodDays?, legalHoldActive?, decisionRationale? }`.
- **72-Hour Breaches:** `GET / POST /psc/ndpa/breaches` with `{ estateId?, title, discoveredAt, occurredAt?, severity, affectedDataCategories: string[], estimatedDataSubjectsCount, description, requiresNdpcNotification? }`; `PATCH /psc/ndpa/breaches/:id` with `{ status?, rootCause?, containmentMeasures?, reportedToNdpcAt?, ndpcSubmissionRef?, notifiedEstateAdminAt? }`.
- **Access Log:** `GET /psc/ndpa-access-log`.

### Client CRM, Estates, Comms & CSAT Ratings (`/psc/clients`, `/psc/estates`, `/psc/client-comms`, `/psc/client-ratings`)
- **Enums:** `ClientType`: `RESIDENTIAL_ESTATE | CORPORATE | INDUSTRIAL | RETAIL | GOVERNMENT | HOSPITALITY`; `ClientStatus`: `PROSPECT | ONBOARDING | ACTIVE | SUSPENDED | CHURNED`; `ClientEstateOnboardingStatus`: `PROSPECT | CONTRACT_DRAFT | AWAITING_HUB_GRANT | ACTIVE | INACTIVE`; `CommChannel`: `EMAIL | PHONE | MEETING | WHATSAPP | SITE_VISIT | ESCALATION`; `CommDirection`: `INBOUND | OUTBOUND`.
- **Clients (`GET / POST /psc/clients`, `GET / PATCH /psc/clients/:id`, `POST /psc/clients/:id/create-login`):**
  - **Create:** `{ organizationName, tradingName?, clientType, rcOrTinNumber?, primaryContactName, primaryContactEmail, primaryContactPhone, billingAddress, city, state, logoUrl?, accountManagerUserId?, status? }`.
  - **Update:** `{ organizationName?, tradingName?, primaryContactName?, primaryContactEmail?, primaryContactPhone?, billingAddress?, status?, accountManagerUserId? }`.
  - **Create Client Portal Login (`POST /psc/clients/:id/create-login`):** `{ estateId?, email?, fullName?, phone?, jobTitle?, password? }` — provisions an `ESTATE_ADMIN` user bound to the client estate (defaults contact fields from the CRM record and estate from the first linked estate).
- **Estates (`GET / POST /psc/estates`, `GET / PATCH /psc/estates/:id`):**
  - **Create:** `{ clientId?, hubEstateId?, branchOrEstateName, branchCode, address, city, state, totalUnitsOrHouses?, contactName, contactEmail, contactPhone, onboardingStatus? }`.
  - **Update:** `{ hubEstateId?, branchOrEstateName?, totalUnitsOrHouses?, contactName?, contactEmail?, contactPhone?, onboardingStatus? }`.
- **Client Comms (`GET / POST /psc/client-comms`, `PATCH /psc/client-comms/:id`):**
  - **Create:** `{ clientId?, estateId?, channel, direction, subject, summary, contactPersonName, followUpDate?, attachmentUrls? }`; **Update:** `{ followUpCompleted?, summary? }`.
- **Client Ratings (`GET / POST /psc/client-ratings`, `PATCH /psc/client-ratings/:id/respond`):**
  - **Create:** `{ pscId?, estateId, clientId?, contractId?, period?, overallStars (1-5), guardConductStars?, punctualityStars?, incidentResponseStars?, supervisionStars?, comment? }`; **Respond:** `{ pscResponse }`.

### Field Inspector Feedback (`/psc/inspector-feedback`)
- **Status Enum (`InspectorFeedbackStatus`):** `SUBMITTED | ACKNOWLEDGED | ACTIONED | CLOSED`.
- **Create (`POST /psc/inspector-feedback`):** `{ inspectorName?, estateId, siteId?, guardId?, visitDate, turnoutScore (1-5), alertnessScore (1-5), postComplianceScore (1-5), observations, recommendations?, evidencePhotoUrls?, requiresFollowUp? }`.
- **Update (`PATCH /psc/inspector-feedback/:id`):** `{ status?, managementRemarks?, requiresFollowUp? }`.

---

## Phase 11 — Client Portal (`/client/*`), In-App Notifications, User Deactivation, Invite Token Rotation, Global Trainings & SOS RBAC

### 1. Client Estate Portal (`/api/v1/client/*` — `ESTATE_ADMIN` Only)
All `/client/*` endpoints are read-only and derive `pscId` and `estateId` strictly from the authenticated user's JWT (`user.pscId`, `user.estateId`) — never from query parameters. Returns `403 Forbidden` if `estateId` scope is missing.

| Method & Path | Query Params | Description |
| :--- | :--- | :--- |
| `GET /api/v1/client/shifts` | `startDate?`, `endDate?`, `guardId?` | Lists roster shift assignments scoped to the client's `estateId`. |
| `GET /api/v1/client/guards` | — | Lists guards deployed to the client's `estateId` using an **NDPA-safe projection** (`id`, `firstName`, `lastName`, `employeeReferenceNumber`, `phone`, `employmentStatus`, `isEligibleForDeployment`, `licenceNumber`, `licenceExpiryDate`, `assignedPost`, `shiftPattern`). Strips salary, allowances, bank account, guarantor, address, email, RSA PIN, and tax ID. |
| `GET /api/v1/client/incidents` | `isSos?` (`true \| false`) | Lists incidents scoped to the client's `estateId`. |
| `GET /api/v1/client/invoices` | — | Lists billing invoices scoped to the client's `estateId`. |
| `GET /api/v1/client/contracts` | — | Lists security contracts scoped to the client's `estateId`. |

### 2. Contract Termination & Client Termination Requests
* **`POST /api/v1/contracts/:id/request-termination`** (`ESTATE_ADMIN` only):
  * **Body:** `{ reason: string, preferredEndDate?: string (ISO-8601) }`
  * Verifies the contract belongs to `user.pscId` and `user.estateId` and is not already `TERMINATED`.
  * Creates a `PENDING` `PscContractTerminationRequest`, leaves the contract `ACTIVE`, and triggers an in-app notification for PSC administrators.
* **`GET /api/v1/contracts/:id/termination-requests`** (`PSC_SUPER_ADMIN`, `PSC_ADMIN`, `ESTATE_ADMIN`, `D_DEGREE_INTERNAL_ADMIN`):
  * Lists termination requests for the contract (`ESTATE_ADMIN` is restricted to contracts matching `user.estateId`).
* **`PATCH /api/v1/contracts/:id/terminate`** (`PSC_SUPER_ADMIN`, `PSC_ADMIN`, `D_DEGREE_INTERNAL_ADMIN`):
  * Immediate contract termination and grant revocation is now restricted strictly to PSC administrators (clients must use `POST /contracts/:id/request-termination`).

### 3. Centralized In-App Notifications (`/api/v1/notifications`)
Available to all authenticated roles, automatically scoped by `pscId`, `userId`, and (for `ESTATE_ADMIN`) `estateId`.

* **`GET /api/v1/notifications`**
  * **Query Params:** `unreadOnly?` (`boolean`), `type?` (`string`), `page?` (default `1`), `limit?` (default `25`, max `100`).
  * **Response (`data`):** `{ items: Notification[], unreadCount: number, total: number, page: number, limit: number }` (also mirrored in `meta`).
* **`PATCH /api/v1/notifications/:id/read`** — Marks a single visible notification as read (`isRead: true`, `readAt`).
* **`PATCH /api/v1/notifications/read-all`** — Marks all unread visible notifications for the current user as read and returns `{ updatedCount }`.

### 4. Platform User Update, Soft-Deactivation & `ESTATE_ADMIN` Welcome Email
* **`PATCH /api/v1/auth/users/:id`** (`PSC_SUPER_ADMIN`, `PSC_ADMIN`):
  * **Body:** `{ fullName?, phone?, jobTitle?, department?, assignedSiteIds?, estateId?, isActive? }`
  * Blocks self-deactivation (`isActive: false` when `id === currentUser.id` returns `400 Bad Request`).
* **`DELETE /api/v1/auth/users/:id`** (`PSC_SUPER_ADMIN`, `PSC_ADMIN`):
  * Soft-deactivates the user (`isActive: false`), syncs member status downstream, and blocks self-deactivation.
* **Automated `ESTATE_ADMIN` Welcome Email on `POST /api/v1/auth/users`:**
  * When `role === "ESTATE_ADMIN"`, the backend triggers DDSafe Identity Service onboarding (which handles email verification & password setup — no plaintext passwords are ever emailed) **and** dispatches a branded welcome email via Resend containing the PSC company name, assigned `estateId` scope, and client portal `/login` URL.

### 5. Guard Self-Onboarding Invite Token Management
* **`GET /api/v1/workforce/guards/invite-token`** & **`POST /api/v1/workforce/guards/invite-token`** (`PSC_SUPER_ADMIN`, `PSC_ADMIN`, `HR_MANAGER`, `D_DEGREE_INTERNAL_ADMIN`):
  * Fetches or generates the persisted `INV-PSC-...` company invite token (`{ pscId, inviteToken }`).
* **`POST /api/v1/workforce/guards/invite-token/rotate`** & **`DELETE /api/v1/workforce/guards/invite-token`** (`PSC_SUPER_ADMIN`, `PSC_ADMIN`, `HR_MANAGER`, `D_DEGREE_INTERNAL_ADMIN`):
  * Revokes the previous token and issues a new `INV-PSC-...` token (`{ pscId, inviteToken, rotatedAt }`). `POST /api/v1/workforce/guards/self-onboard` rejects revoked tokens once a company token has been issued.

### 6. Global Guard Training Records
* **`GET /api/v1/workforce/trainings`** (and alias **`GET /api/v1/workforce/guards/trainings`**) (`PSC_SUPER_ADMIN`, `PSC_ADMIN`, `HR_MANAGER`, `SUPREME_GUARD`, `D_DEGREE_INTERNAL_ADMIN`):
  * **Query Params:** `guardId?`, `status?` (`VALID | EXPIRED`), `search?` (matches course title, institution, guard name, or employee reference).
  * Returns flattened training & certification records across all guards in the PSC tenant, sorted by `certificationDate` descending.

### 7. SOS Backup Inbox RBAC & Payroll Reopen
* **SOS Inbox (`GET /api/v1/psc/sos/inbox`, `GET /api/v1/psc/sos/inbox/:itemId`):**
  * Now allows **`PSC_SUPER_ADMIN`** (read-only) in addition to **`SUPREME_GUARD`**, subject to active company/grant/`SOS_LOCATION` checks.
  * Action endpoints (`POST /api/v1/psc/sos/inbox/:itemId/acknowledge` and `POST /api/v1/psc/sos/inbox/:itemId/dispatch`) remain strictly **`SUPREME_GUARD`**-only.
* **Payroll Run Reopen (`PATCH /api/v1/psc/payroll/runs/:id/reopen`):**
  * Live for `PSC_SUPER_ADMIN`, `FINANCE_MANAGER`, and `D_DEGREE_INTERNAL_ADMIN` (`{ reason }` audit payload).

---

## 10. Need Help or Found an Issue?

* **API Documentation:** [http://localhost:5000/api/docs](http://localhost:5000/api/docs) (and `<RENDER_URL>/api/docs-json` when `ENABLE_SWAGGER_IN_PROD=true`)
* **OpenAPI Raw Spec:** `./openapi.json`
* **Backend Team Contact:** DDSafe Engineering Team (`engineering@ddsafe.ng`)

