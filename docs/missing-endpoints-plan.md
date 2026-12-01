# DDSafe PSC Backend — Missing Endpoints Implementation Plan

Target codebase: [ddsafe-PSC](file:///C:/Users/olana/OneDrive/Documents/ddsafe-PSC/package.json) (`NestJS 11` · `Prisma 7 / PostgreSQL` · `@nestjs/swagger` · Global prefix `/api/v1`)

> [!IMPORTANT]
> **Active Workspace Check:** Your editor currently has `e_d_m_s` open as the active workspace, while the DDSafe PSC backend repository lives at `C:\Users\olana\OneDrive\Documents\ddsafe-PSC`. Before executing this plan, either open/add `C:\Users\olana\OneDrive\Documents\ddsafe-PSC` to your workspace or confirm we should apply changes directly to that repository.

---

## 1. Cross-Cutting Architectural Foundations & Guard Fixes

Before adding the 11 new feature modules, two critical cross-cutting issues in the existing [ddsafe-PSC](file:///C:/Users/olana/OneDrive/Documents/ddsafe-PSC/src/app.module.ts) codebase must be addressed so new `/psc/*` routes and roles work seamlessly:

> [!CAUTION]
> **`JwtAuthGuard` Route-Parameter Collision Fix:** In [jwt-auth.guard.ts](file:///C:/Users/olana/OneDrive/Documents/ddsafe-PSC/src/common/guards/jwt-auth.guard.ts#L95-L185), any route matching `routePath.includes('/psc/') && request.params.id` currently asserts `request.params.id === currentUser.pscId` and throws `403 Cross-tenant access denied`. That worked when [psc-company.controller.ts](file:///C:/Users/olana/OneDrive/Documents/ddsafe-PSC/src/modules/psc-company/controllers/psc-company.controller.ts#L40-L226) was the only `/psc/*` controller, where `:id` was always `pscId`. With new sub-resources (`/psc/payroll/runs/:id`, `/psc/leaves/:id`, `/psc/firearms/:id`, `/psc/candidates/:id`, etc.), `:id` is the entity ID.
> - **Fix:** Scope the `params.id === currentUser.pscId` guard check strictly to `PscCompanyController` paths (`/api/v1/psc/:id` and `/api/v1/psc/:id/(verify-cac|verification|eligibility|activate|verify-nscdc)`), while continuing to auto-bind `request.query.pscId = currentUser.pscId` and enforcing `where: { id, pscId }` in every service method.
> - **Estate Admin Route Allowlist:** Update [jwt-auth.guard.ts](file:///C:/Users/olana/OneDrive/Documents/ddsafe-PSC/src/common/guards/jwt-auth.guard.ts#L109-L119) so `ESTATE_ADMIN` tokens can also call `/auth/change-password`, `/auth/logout`, `/psc/client-ratings`, `/psc/sla`, `/psc/sla-breaches`, and `/psc/ndpa/retention/:estateId` (strictly scoped to `currentUser.estateId`).

### Shared-Database & Service Conventions
1. **PSC-Owned Tables Only:** Following the shared-DB boundary in [schema.prisma](file:///C:/Users/olana/OneDrive/Documents/ddsafe-PSC/prisma/schema.prisma#L2136-L2455), all new Prisma models use the `Psc*` prefix and never mutate Hub-owned tables (`Estate`, `User`, `Guard`, `Resident`) directly.
2. **Dual Persistence (Prisma + Seeded In-Memory Fallback):** Match [workforce.service.ts](file:///C:/Users/olana/OneDrive/Documents/ddsafe-PSC/src/modules/workforce/services/workforce.service.ts#L28-L110) and [audits.service.ts](file:///C:/Users/olana/OneDrive/Documents/ddsafe-PSC/src/modules/audits/services/audits.service.ts#L13-L104) by persisting to PostgreSQL when `prisma.isDbConnected` is `true` and maintaining deterministic seeded fallback records (`psc-secureforce-001`, `estate-oderasafe`, `guard-001`) for offline dev and Jest suites.
3. **Standard Envelopes & OpenAPI Export:** Every endpoint uses `ApiResponseDto<T>`, `class-validator` DTOs (`whitelist: true, forbidNonWhitelisted: true`), `@Roles(...)`, and Swagger decorators, regenerating [openapi.json](file:///C:/Users/olana/OneDrive/Documents/ddsafe-PSC/openapi.json) via `npm run docs:export`.

```mermaid
flowchart TD
  FE["PSC / Estate Frontend"] -->|"Bearer JWT + /api/v1/*"| Guard["JwtAuthGuard + RolesGuard"]
  Guard --> AuthMod["Phase 1: Auth, Roles & Uploads"]
  Guard --> WorkforceHR["Phase 2: Candidates, Leaves, Overtime & Welfare"]
  Guard --> FinOps["Phase 3: Nigerian Payroll, PAYE & Pension Ledgers"]
  Guard --> RegOps["Phase 4: Firearms Armory, SLA Breaches & NDPA 2023"]
  Guard --> CRM["Phase 5: Client Directory, Comms, Ratings & Inspector Feedback"]
  AuthMod --> S3["StorageProviderPort (S3 / R2 / Local Dev)"]
  AuthMod --> IdP["DDSafe Identity Service + Token Denylist"]
  WorkforceHR --> DB[("PostgreSQL Shared DB (Psc* Models Only)")]
  FinOps --> DB
  RegOps --> DB
  CRM --> DB
```

---

## 2. Module-by-Module Endpoint & Schema Design

### Gap 10 & Gap 7A — Authenticated Password Change, Logout & Expanded Role Accounts
**Files to Modify / Create:**
- [role.enum.ts](file:///C:/Users/olana/OneDrive/Documents/ddsafe-PSC/src/common/enums/role.enum.ts), [schema.prisma](file:///C:/Users/olana/OneDrive/Documents/ddsafe-PSC/prisma/schema.prisma#L488-L493), [auth.dto.ts](file:///C:/Users/olana/OneDrive/Documents/ddsafe-PSC/src/modules/auth/dto/auth.dto.ts), [auth.controller.ts](file:///C:/Users/olana/OneDrive/Documents/ddsafe-PSC/src/modules/auth/controllers/auth.controller.ts), [auth.service.ts](file:///C:/Users/olana/OneDrive/Documents/ddsafe-PSC/src/modules/auth/services/auth.service.ts), [identity-client.service.ts](file:///C:/Users/olana/OneDrive/Documents/ddsafe-PSC/src/modules/auth/services/identity-client.service.ts)
- `src/modules/role-accounts/` (`role-accounts.module.ts`, `role-accounts.controller.ts`, `role-accounts.service.ts`, `dto/role-account.dto.ts`)

**Schema Changes:**
- Expand `PscRole` & `UserRole`: add `INSPECTOR`, `HR_MANAGER`, `FINANCE_MANAGER` (and support `ESTATE_ADMIN` in `InvitePscUserDto` with required `estateId` when `role === 'ESTATE_ADMIN'`).
- Add nullable `estateId String?`, `assignedSiteIds Json?`, `department String?`, and `passwordChangedAt DateTime?` to `PscUser`.
- Add `PscRevokedToken` (`jti`, `userId`, `expiresAt`, `reason`) for stateless access/refresh token revocation on logout and password change, checked in `JwtAuthGuard`.

**Endpoints:**
| Method | Path (`/api/v1/...`) | Roles | Behaviour |
|---|---|---|---|
| `POST` | `/auth/change-password` | `@RequireAuth()` (All authenticated) | Validates `currentPassword` + `newPassword` (12–128 chars, != current). Proxies to Identity Service if `identityId` is linked (with local fallback update when unlinked), sets `passwordChangedAt`, and revokes prior tokens. |
| `POST` | `/auth/logout` | `@RequireAuth()` (All authenticated) | Accepts optional `{ refreshToken, allDevices }`. Records access token `jti` + `refreshToken` `jti` in `PscRevokedToken` (and notifies Identity Service if RS256). |
| `POST` | `/auth/users` | `PSC_SUPER_ADMIN`, `PSC_ADMIN` | Updated `ALLOWED_PSC_USER_ROLES` to accept `PSC_SUPER_ADMIN`, `SUPREME_GUARD`, `PSC_ADMIN`, `PSC_BILLING_ADMIN`, `INSPECTOR`, `HR_MANAGER`, `FINANCE_MANAGER`, and `ESTATE_ADMIN` (requires `estateId` for `ESTATE_ADMIN`). |
| `GET` / `POST` / `PATCH` | `/psc/inspectors`, `/psc/inspectors/:id` | `PSC_SUPER_ADMIN`, `PSC_ADMIN`, `SUPREME_GUARD` | List, invite, update (`assignedSiteIds`, `isActive`), or deactivate field `INSPECTOR` accounts. |
| `GET` / `POST` / `PATCH` | `/psc/hr-users`, `/psc/hr-users/:id` | `PSC_SUPER_ADMIN`, `PSC_ADMIN` | List, invite, and manage `HR_MANAGER` accounts. |
| `GET` / `POST` / `PATCH` | `/psc/finance-users`, `/psc/finance-users/:id` | `PSC_SUPER_ADMIN`, `PSC_ADMIN` | List, invite, and manage `FINANCE_MANAGER` accounts. |

> [!NOTE]
> Existing `@Roles(...)` decorators on `WorkforceController` (+ `HR_MANAGER`), `BillingController` (+ `FINANCE_MANAGER`), and `AuditsController` (+ `INSPECTOR`) will also be updated so these new roles have functional access to their domain modules.

---

### Gap 11 — Multipart File Upload Service
**Files to Create:**
- `src/modules/uploads/` (`uploads.module.ts`, `controllers/uploads.controller.ts`, `services/uploads.service.ts`, `ports/storage-provider.port.ts`, `adapters/s3-storage.adapter.ts`, `adapters/local-storage.adapter.ts`, `dto/upload-file.dto.ts`)

**Schema Changes:**
- `PscMediaAsset`: `id`, `pscId?`, `uploadedByUserId?`, `category` (`LOGO | COMPLIANCE_DOC | LICENCE | CERTIFICATE | AUDIT_EVIDENCE | INCIDENT_EVIDENCE | WELFARE | FIREARM | CANDIDATE_CV | GENERAL`), `originalName`, `mimeType`, `sizeBytes`, `storageKey`, `url`, `sha256Hash`, `createdAt`.

**Design & Security:**
- Uses NestJS Express `FileInterceptor` / `FilesInterceptor` (`multer` memory buffer, max `10 MB` per file, max `10` files per batch).
- Validates MIME allowlist (`image/jpeg`, `image/png`, `image/webp`, `application/pdf`) **and** file magic bytes (`%PDF-`, JPEG `FF D8 FF`, PNG `89 50 4E 47`, WebP `RIFF....WEBP`) to prevent spoofed extensions.
- Pluggable `StorageProviderPort`: uses S3 / Cloudflare R2 / Supabase S3 (`@aws-sdk/client-s3`) when `STORAGE_S3_BUCKET` is configured in `.env`, with a safe local/ephemeral fallback URL server (`GET /api/v1/uploads/files/:key` with `Content-Disposition` + `X-Content-Type-Options: nosniff`) for local dev and staging tests.
- All existing DTO fields (`logoUrl`, `complianceDocuments[].url`, `documentUrl`, `certificateUrl`, `evidencePhotoUrls`, `evidencePhotos`) remain backward-compatible URL strings populated from the upload response.

**Endpoints:**
| Method | Path (`/api/v1/...`) | Roles | Behaviour |
|---|---|---|---|
| `POST` | `/psc/uploads` & `/uploads` | `@RequireAuth()` (plus controlled public category `LOGO`/`COMPLIANCE_DOC` for registration if needed) | `multipart/form-data` (`file`, `category`). Returns `{ id, url, key, mimeType, sizeBytes, originalName, category }`. |
| `POST` | `/psc/uploads/batch` & `/uploads/batch` | `@RequireAuth()` | `multipart/form-data` (`files[]`, `category`). Uploads up to 10 evidence photos/documents in one request and returns `{ files: [...], urls: [...] }`. |
| `POST` | `/psc/uploads/presign` | `@RequireAuth()` | Generates a short-lived S3 presigned `PUT` URL + final public/CDN `url` when S3 is configured. |

---

### Gap 7B — Inspector Feedback (`/psc/inspector-feedback`)
**Files to Create:**
- `src/modules/inspector-feedback/` (`inspector-feedback.module.ts`, `controllers/inspector-feedback.controller.ts`, `services/inspector-feedback.service.ts`, `dto/inspector-feedback.dto.ts`)

**Schema Changes:**
- `PscInspectorFeedback`: `id`, `pscId`, `inspectorId`, `inspectorName`, `estateId`, `siteId?`, `guardId?`, `visitDate`, `turnoutScore` (1–5), `alertnessScore` (1–5), `postComplianceScore` (1–5), `observations`, `recommendations?`, `evidencePhotoUrls` (`Json`), `requiresFollowUp` (`Boolean`), `status` (`SUBMITTED | ACKNOWLEDGED | ACTIONED | CLOSED`), `resolvedBy?`, `resolvedAt?`, `createdAt`, `updatedAt`.

**Endpoints:**
- `GET /psc/inspector-feedback` — Filter by `estateId`, `siteId`, `inspectorId`, `guardId`, `status`, `requiresFollowUp`, date range, pagination.
- `POST /psc/inspector-feedback` — Submit field inspection feedback (`INSPECTOR`, `SUPREME_GUARD`, `PSC_ADMIN`, `PSC_SUPER_ADMIN`).
- `GET /psc/inspector-feedback/:id` — Single feedback report detail.
- `PATCH /psc/inspector-feedback/:id` — Acknowledge, attach management remarks, or close follow-up (`SUPREME_GUARD`, `PSC_ADMIN`, `PSC_SUPER_ADMIN`).

---

### Gap 8 — HR Recruitment Pipeline (`/psc/candidates/*`)
**Files to Create:**
- `src/modules/recruitment/` (`recruitment.module.ts`, `controllers/candidates.controller.ts`, `services/candidates.service.ts`, `dto/candidate.dto.ts`)

**Schema Changes:**
- `enum PscCandidateStage`: `APPLIED`, `SCREENING`, `PHYSICAL_APTITUDE`, `INTERVIEW`, `VETTING_NIN`, `GUARANTOR_CHECK`, `MEDICAL_CLEARANCE`, `OFFERED`, `HIRED`, `REJECTED`, `WITHDRAWN`.
- `PscCandidate`: `id`, `pscId`, `firstName`, `lastName`, `email?`, `phone`, `address`, `dateOfBirth?`, `gender?`, `stateOfOrigin?`, `ninNumber?`, `ninVerified` (`Boolean`), `appliedPosition`, `source?`, `stage` (`PscCandidateStage`), `cvDocumentUrl?`, `certificateUrls` (`Json`), `interviewScore?`, `medicalFitStatus?`, `guarantorDetails` (`Json?`), `stageHistory` (`Json`), `rejectionReason?`, `convertedGuardId?` (`@unique`), `createdAt`, `updatedAt`.

**Endpoints:**
- `GET /psc/candidates` — Paginated candidate pipeline with filters (`stage`, `search`, `ninVerified`) + `meta.stageCounts` for Kanban columns.
- `POST /psc/candidates` — Create candidate record (`HR_MANAGER`, `PSC_ADMIN`, `PSC_SUPER_ADMIN`).
- `GET /psc/candidates/:id` — Candidate profile + chronological `stageHistory`.
- `PATCH /psc/candidates/:id` — Update candidate bio, vetting flags, interview score, guarantor info, or uploaded document URLs.
- `PATCH /psc/candidates/:id/stage` — Move candidate across pipeline stages (`toStage`, `notes`, `rejectionReason?`) with stage-gate validation (e.g., cannot move to `HIRED` if `REJECTED`).
- `POST /psc/candidates/:id/hire` (alias `/convert-to-guard`) — Promotes candidate to `HIRED`, creates a `PscGuard` via `WorkforceService`, and returns both `{ candidate, guard }`.

---

### Gap 2 — Guard Leaves & Overtime (`/psc/leaves/*`, `/psc/overtime/*`)
**Files to Create:**
- `src/modules/leaves-overtime/` (`leaves-overtime.module.ts`, `controllers/leaves.controller.ts`, `controllers/overtime.controller.ts`, `services/leaves.service.ts`, `services/overtime.service.ts`, `dto/leave.dto.ts`, `dto/overtime.dto.ts`)

**Schema Changes:**
- `enum PscLeaveType`: `ANNUAL`, `SICK`, `COMPASSIONATE`, `MATERNITY`, `PATERNITY`, `UNPAID`, `STUDY`.
- `enum PscApprovalStatus`: `PENDING`, `APPROVED`, `REJECTED`, `CANCELLED`.
- `PscLeaveRequest`: `id`, `pscId`, `guardId`, `leaveType`, `startDate`, `endDate`, `totalDays`, `isPaid` (`Boolean`), `reason`, `supportingDocumentUrl?`, `status` (`PscApprovalStatus`), `reviewedByUserId?`, `reviewNotes?`, `reviewedAt?`, `conflictingShiftIds` (`Json`), `createdAt`, `updatedAt`.
- `PscOvertimeRequest`: `id`, `pscId`, `guardId`, `estateId`, `siteId?`, `rosterShiftId?`, `workDate`, `hoursWorked` (`Decimal`), `rateMultiplier` (`Decimal`, default `1.5`), `hourlyBaseRate` (`Decimal`), `calculatedAmount` (`Decimal`), `reason`, `status` (`PscApprovalStatus`), `approvedByUserId?`, `approvedAt?`, `payrollRunId?`, `createdAt`, `updatedAt`.

**Endpoints:**
- **Leaves:**
  - `GET /psc/leaves` — List leave requests (`guardId`, `leaveType`, `status`, `from`, `to`).
  - `GET /psc/leaves/balances/:guardId` — Annual/sick/compassionate entitlement, days taken, and remaining balance for the calendar year.
  - `POST /psc/leaves` — Submit leave request (`GUARD`, `SUPER_GUARD`, `SUPREME_GUARD`, `HR_MANAGER`, `PSC_ADMIN`, `PSC_SUPER_ADMIN`). Automatically detects overlapping `PscRosterShift` assignments and attaches `conflictingShiftIds`.
  - `GET /psc/leaves/:id` — Leave detail + roster impact preview.
  - `PATCH /psc/leaves/:id/approve` — Approves leave (`HR_MANAGER`, `SUPREME_GUARD`, `PSC_ADMIN`, `PSC_SUPER_ADMIN`) and updates `PscGuard.employmentStatus` to `ON_LEAVE` when active.
  - `PATCH /psc/leaves/:id/reject` & `PATCH /psc/leaves/:id/cancel`.
- **Overtime:**
  - `GET /psc/overtime` — List overtime entries (`guardId`, `estateId`, `status`, `unpaidOnly`, `period`).
  - `POST /psc/overtime` — Submit overtime claim/log.
  - `GET /psc/overtime/:id` — Overtime detail.
  - `PATCH /psc/overtime/:id/approve` — Locks `calculatedAmount` for automatic pickup by the Payroll module (`HR_MANAGER`, `FINANCE_MANAGER`, `SUPREME_GUARD`, `PSC_ADMIN`, `PSC_SUPER_ADMIN`).
  - `PATCH /psc/overtime/:id/reject`.

---

### Gap 1 — Payroll, Payslips, Bank Export & Statutory Ledgers (`/psc/payroll/*`)
**Files to Create / Modify:**
- Modify [schema.prisma](file:///C:/Users/olana/OneDrive/Documents/ddsafe-PSC/prisma/schema.prisma#L2224-L2255) & [create-guard.dto.ts](file:///C:/Users/olana/OneDrive/Documents/ddsafe-PSC/src/modules/workforce/dto/create-guard.dto.ts) to persist guard salary/bank/pension/tax fields (`basicSalary`, `housingAllowance`, `transportAllowance`, `otherAllowances`, `bankName`, `bankCode`, `accountNumber`, `accountName`, `pfaName`, `rsaPin`, `taxId`).
- Create `src/modules/payroll/` (`payroll.module.ts`, `controllers/payroll.controller.ts`, `services/payroll.service.ts`, `services/nigeria-statutory-calculator.ts`, `dto/payroll.dto.ts`).

**Schema Changes:**
- `enum PscPayrollRunStatus`: `DRAFT`, `CALCULATED`, `PENDING_APPROVAL`, `APPROVED`, `PAID`, `CANCELLED`.
- `PscPayrollRun`: `id`, `pscId`, `period` (`YYYY-MM`, `@@unique([pscId, period])`), `status`, `headcount`, `totalGross`, `totalOvertime`, `totalDeductions`, `totalEmployeePension`, `totalEmployerPension`, `totalPaye`, `totalNetPay`, `calculatedAt?`, `approvedByUserId?`, `approvedAt?`, `paidAt?`, `paymentBatchRef?`, `createdAt`, `updatedAt`.
- `PscPayslip`: `id`, `payrollRunId`, `pscId`, `guardId`, `period`, `daysWorked`, `unpaidLeaveDays`, `basicSalary`, `housingAllowance`, `transportAllowance`, `otherAllowances`, `overtimeHours`, `overtimePay`, `grossPay`, `employeePension` (8% of BHT), `employerPension` (10% of BHT), `nhfDeduction` (optional 2.5% of Basic), `taxableIncome`, `payeTax` (Nigerian PITA graduated bands + CRA relief, with minimum-wage PAYE exemption), `otherDeductions`, `netPay`, `bankName`, `bankCode`, `accountNumber`, `accountName`, `pfaName?`, `rsaPin?`, `taxId?`.
- `PscStatutoryLedgerEntry`: `id`, `pscId`, `payrollRunId`, `period`, `ledgerType` (`PAYE | PENSION`), `authorityOrPfaName`, `employeeAmount`, `employerAmount`, `totalAmount`, `remittanceStatus` (`PENDING | REMITTED`), `remittanceReference?`, `receiptDocumentUrl?`, `remittedAt?`, `createdAt`.

**Endpoints:**
| Method | Path (`/api/v1/...`) | Roles | Behaviour |
|---|---|---|---|
| `GET` | `/psc/payroll/runs` | `PSC_SUPER_ADMIN`, `FINANCE_MANAGER`, `PSC_BILLING_ADMIN`, `HR_MANAGER` | List payroll runs by year/status. |
| `POST` | `/psc/payroll/runs` | `PSC_SUPER_ADMIN`, `FINANCE_MANAGER`, `PSC_BILLING_ADMIN`, `HR_MANAGER` | Create & auto-calculate draft payroll run for `period` (`YYYY-MM`), pulling active guards, approved overtime (`payrollRunId == null`), and unpaid leaves. |
| `GET` | `/psc/payroll/runs/:id` | Same | Payroll run header + summary totals + payslips list. |
| `POST` | `/psc/payroll/runs/:id/calculate` | Same | Recomputes payslips (supports per-guard bonus/deduction overrides before approval). |
| `PATCH` | `/psc/payroll/runs/:id/approve` | `PSC_SUPER_ADMIN`, `FINANCE_MANAGER` | Locks payslips, marks linked overtime items attached, and generates `PscStatutoryLedgerEntry` rows for PAYE & Pension (grouped by PFA). |
| `PATCH` | `/psc/payroll/runs/:id/mark-paid` | `PSC_SUPER_ADMIN`, `FINANCE_MANAGER`, `PSC_BILLING_ADMIN` | Marks run `PAID` with bank batch reference. |
| `GET` | `/psc/payroll/runs/:id/payslips` & `/psc/payroll/payslips/:payslipId` | Same (+ `GUARD` for own payslips) | List or fetch detailed itemised payslip breakdown. |
| `GET` | `/psc/payroll/runs/:id/bank-export` | `PSC_SUPER_ADMIN`, `FINANCE_MANAGER`, `PSC_BILLING_ADMIN` | Exports bank schedule (`?format=csv\|json`, compatible with NIBSS / Paystack Bulk Transfer CSV headers). |
| `GET` | `/psc/payroll/ledgers/paye` & `/psc/payroll/ledgers/pension` | `PSC_SUPER_ADMIN`, `FINANCE_MANAGER`, `PSC_BILLING_ADMIN` | View monthly PAYE & Pension schedules, totals, and remittance status. |
| `PATCH` | `/psc/payroll/ledgers/:id/remit` | `PSC_SUPER_ADMIN`, `FINANCE_MANAGER` | Record statutory remittance receipt URL & payment reference. |

---

### Gap 4 — Firearms & Armory Register (`/psc/firearms/*`)
**Files to Create:**
- `src/modules/firearms/` (`firearms.module.ts`, `controllers/firearms.controller.ts`, `services/firearms.service.ts`, `dto/firearm.dto.ts`)

**Schema Changes:**
- `PscFirearm`: `id`, `pscId`, `serialNumber` (`@@unique([pscId, serialNumber])`), `make`, `model`, `weaponType` (`PUMP_ACTION | RIFLE | PISTOL | SHOTGUN | OTHER`), `calibre`, `permitNumber`, `issuingAuthority` (default `NPF / NSCDC`), `permitExpiryDate`, `certificateUrl?`, `armoryLocation`, `status` (`IN_ARMORY | ISSUED | UNDER_MAINTENANCE | DECOMMISSIONED | LOST_REPORTED`), `currentCustodianGuardId?`, `currentEstateId?`, `lastInspectionDate?`, `createdAt`, `updatedAt`.
- `PscFirearmCustodyLog`: `id`, `pscId`, `firearmId`, `guardId`, `estateId`, `siteId?`, `action` (`SIGN_OUT | SIGN_IN`), `roundsIssued`, `roundsReturned?`, `roundsExpended?`, `conditionOnAction`, `authorizedByUserId`, `notes?`, `occurredAt`.
- `PscAmmunitionStock`: `id`, `pscId`, `calibre` (`@@unique([pscId, calibre, armoryLocation])`), `armoryLocation`, `quantityAvailable`, `reorderThreshold`, `lotNumber?`, `updatedAt`.
- `PscAmmunitionMovement`: `id`, `pscId`, `stockId`, `movementType` (`RESTOCK | ISSUE | RETURN | EXPENDED | AUDIT_ADJUSTMENT`), `quantityDelta`, `balanceAfter`, `referenceFirearmId?`, `performedByUserId`, `notes?`, `createdAt`.
- `PscFirearmInspection`: `id`, `pscId`, `firearmId`, `inspectorUserId`, `inspectionDate`, `condition` (`SERVICEABLE | NEEDS_CLEANING | DEFECTIVE`), `serialVerified` (`Boolean`), `safetyMechanismPassed` (`Boolean`), `barrelClearPassed` (`Boolean`), `findings`, `evidencePhotoUrls` (`Json`), `nextInspectionDue?`, `createdAt`.

**Endpoints:**
- `GET /psc/firearms` & `POST /psc/firearms` — List/filter armory weapons and register new licensed weapon.
- `GET /psc/firearms/:id` & `PATCH /psc/firearms/:id` — Weapon detail (including custody log & inspection history) and status/permit updates.
- `POST /psc/firearms/:id/issue` & `POST /psc/firearms/:id/return` — Sign weapon + ammunition out/in to an eligible guard, auto-adjusting `PscAmmunitionStock` and blocking issuance if permit is expired or weapon is `DEFECTIVE`/`UNDER_MAINTENANCE`.
- `GET /psc/firearms/ammunition` & `POST /psc/firearms/ammunition/movements` — Calibre stock levels, low-stock alerts, and restock/adjustment ledger.
- `GET /psc/firearms/inspections` & `POST /psc/firearms/:id/inspections` (plus `POST /psc/firearms/inspections`) — Weapon inspection register; `DEFECTIVE` outcomes automatically transition the weapon to `UNDER_MAINTENANCE`.

---

### Gap 5 — Guard Welfare (`/psc/welfare/*`)
**Files to Create:**
- `src/modules/welfare/` (`welfare.module.ts`, `controllers/welfare.controller.ts`, `services/welfare.service.ts`, `dto/welfare.dto.ts`)

**Schema Changes:**
- `PscMedicalIncident`: `id`, `pscId`, `guardId`, `estateId?`, `siteId?`, `occurredAt`, `injuryOrCondition`, `severity` (`LOW | MEDIUM | HIGH | CRITICAL`), `isDutyRelated` (`Boolean`), `facilityName?`, `treatmentSummary`, `daysOffRecommended` (`Int`), `fitnessToReturn` (`FIT | LIGHT_DUTY | UNFIT_ON_RECOVERY`), `hmoOrInsuranceStatus` (`NOT_FILED | CLAIM_SUBMITTED | APPROVED | REIMBURSED`), `medicalCostAmount` (`Decimal`), `documentUrl?`, `evidencePhotoUrls` (`Json`), `status` (`OPEN | UNDER_TREATMENT | RECOVERED | CLOSED`), `createdAt`, `updatedAt`.
- `PscWelfareComplaint`: `id`, `pscId`, `guardId?` (nullable when anonymous), `isAnonymous` (`Boolean`), `category` (`ALLOWANCE_PAYROLL | UNIFORM_EQUIPMENT | HARASSMENT_CONDUCT | POST_CONDITIONS | SHIFT_FATIGUE | HEALTH_HMO | OTHER`), `priority` (`LOW | MEDIUM | HIGH | URGENT`), `subject`, `description`, `evidencePhotoUrls` (`Json`), `status` (`OPEN | IN_REVIEW | RESOLVED | ESCALATED | CLOSED`), `assignedToUserId?`, `resolutionNotes?`, `resolvedAt?`, `createdAt`, `updatedAt`.

**Endpoints:**
- `GET /psc/welfare/summary` — Welfare dashboard metrics (active medical cases, open complaints by category, HMO claims pending).
- `GET /psc/welfare/medical-incidents`, `POST /psc/welfare/medical-incidents`, `GET /psc/welfare/medical-incidents/:id`, `PATCH /psc/welfare/medical-incidents/:id`.
- `GET /psc/welfare/complaints`, `POST /psc/welfare/complaints` (accessible to `GUARD`, `SUPER_GUARD`, `HR_MANAGER`, `PSC_ADMIN`, `PSC_SUPER_ADMIN`), `GET /psc/welfare/complaints/:id`, `PATCH /psc/welfare/complaints/:id`.

---

### Gap 6 — Client Directory, Communications & Star Ratings (`/psc/clients`, `/psc/estates`, `/psc/client-comms`, `/psc/client-ratings`)
**Files to Create:**
- `src/modules/client-crm/` (`client-crm.module.ts`, `controllers/clients.controller.ts`, `controllers/client-estates.controller.ts`, `controllers/client-comms.controller.ts`, `controllers/client-ratings.controller.ts`, `services/client-crm.service.ts`, `dto/client-crm.dto.ts`)

**Schema Changes:**
- `PscClientOrganization`: `id`, `pscId`, `organizationName`, `tradingName?`, `clientType` (`RESIDENTIAL_ESTATE | CORPORATE | INDUSTRIAL | RETAIL | GOVERNMENT | HOSPITALITY`), `rcOrTinNumber?`, `primaryContactName`, `primaryContactEmail`, `primaryContactPhone`, `billingAddress`, `city`, `state`, `logoUrl?`, `accountManagerUserId?`, `status` (`PROSPECT | ONBOARDING | ACTIVE | SUSPENDED | CHURNED`), `createdAt`, `updatedAt`.
- `PscClientEstate`: `id`, `pscId`, `clientId?`, `hubEstateId?` (optional link to Hub `Estate.id` when connected), `branchOrEstateName`, `branchCode`, `address`, `city`, `state`, `totalUnitsOrHouses` (`Int`, default 0), `contactName`, `contactEmail`, `contactPhone`, `onboardingStatus` (`PROSPECT | CONTRACT_DRAFT | AWAITING_HUB_GRANT | ACTIVE | INACTIVE`), `createdAt`, `updatedAt`.
- `PscClientCommunication`: `id`, `pscId`, `clientId?`, `estateId?`, `channel` (`EMAIL | PHONE | MEETING | WHATSAPP | SITE_VISIT | ESCALATION`), `direction` (`INBOUND | OUTBOUND`), `subject`, `summary`, `contactPersonName`, `loggedByUserId`, `followUpDate?`, `followUpCompleted` (`Boolean`), `attachmentUrls` (`Json`), `createdAt`.
- `PscClientRating`: `id`, `pscId`, `estateId`, `clientId?`, `contractId?`, `period?`, `overallStars` (`Int`, 1–5), `guardConductStars?`, `punctualityStars?`, `incidentResponseStars?`, `supervisionStars?`, `comment?`, `submittedByUserId`, `submittedByName`, `submittedByRole`, `pscResponse?`, `respondedByUserId?`, `respondedAt?`, `createdAt`.

**Endpoints:**
- **Client Organizations (`/psc/clients`):** `GET /psc/clients`, `POST /psc/clients`, `GET /psc/clients/:id`, `PATCH /psc/clients/:id`.
- **Client Branches / Estates (`/psc/estates`):** `GET /psc/estates` (merges PSC-onboarded client estates with Hub-linked grant/contract status), `POST /psc/estates` (onboard new client branch/estate without violating Hub table ownership), `GET /psc/estates/:id`, `PATCH /psc/estates/:id`.
- **Client Comms (`/psc/client-comms`):** `GET /psc/client-comms`, `POST /psc/client-comms`, `PATCH /psc/client-comms/:id` (mark follow-up completed).
- **Client Star Ratings (`/psc/client-ratings`):** `GET /psc/client-ratings` (includes aggregate CSAT average + star distribution in `meta`), `POST /psc/client-ratings` (callable by `ESTATE_ADMIN` for their estate or PSC account managers logging formal client review forms), `PATCH /psc/client-ratings/:id/respond` (PSC management response).

---

### Gap 9 — Standalone SLA Management & Breach Tracking (`/psc/sla`, `/psc/sla-breaches`)
**Files to Create:**
- `src/modules/sla/` (`sla.module.ts`, `controllers/sla.controller.ts`, `controllers/sla-breaches.controller.ts`, `services/sla.service.ts`, `dto/sla.dto.ts`)

**Schema Changes:**
- `PscSlaPolicy`: `id`, `pscId`, `contractId` (`@unique`), `estateId`, `minAttendanceRatePercent` (`Float`), `incidentResponseTimeMinutes` (`Int`), `patrolCoveragePercent` (`Float`), `maxReliefDispatchMinutes` (`Int`, default `60`), `penaltyRatePercent` (`Float`, default `0`), `notes?`, `updatedByUserId?`, `createdAt`, `updatedAt`.
- `PscSlaBreach`: `id`, `pscId`, `estateId`, `contractId`, `slaPolicyId?`, `metricType` (`ATTENDANCE | INCIDENT_RESPONSE | PATROL_COVERAGE | UNCOVERED_SHIFT | AUDIT_NON_COMPLIANCE`), `severity` (`MINOR | MAJOR | CRITICAL`), `targetThreshold`, `actualMeasuredValue`, `occurredAt`, `description`, `rootCause?`, `correctiveAction?`, `penaltyAmount` (`Decimal`, default `0`), `status` (`OPEN | ACKNOWLEDGED | REMEDIATED | WAIVED | PENALTY_APPLIED`), `resolvedByUserId?`, `resolvedAt?`, `createdAt`, `updatedAt`.

**Endpoints:**
- `GET /psc/sla` — Lists SLA policies across all contracts/estates (auto-hydrating from `PscContract.serviceLevelAgreements` where a standalone `PscSlaPolicy` row does not yet exist).
- `GET /psc/sla/:contractId` — Retrieves SLA targets + live compliance snapshot for the contract.
- `PUT /psc/sla/:contractId` & `PATCH /psc/sla/:id` — Updates standalone SLA thresholds & penalty rules and syncs `PscContract.serviceLevelAgreements` in transaction.
- `GET /psc/sla-breaches` — Lists SLA breaches (`estateId`, `contractId`, `metricType`, `severity`, `status`, date range).
- `POST /psc/sla-breaches` — Logs an SLA breach manually.
- `POST /psc/sla-breaches/evaluate` — Evaluates active contracts against audit/incident/roster metrics to auto-flag breaches.
- `GET /psc/sla-breaches/:id` & `PATCH /psc/sla-breaches/:id` — Update root cause, corrective action, waiver, or remediation status.

---

### Gap 3 — NDPA 2023 Compliance Suite (`/psc/ndpa/*`, `/psc/ndpa-access-log`)
**Files to Create:**
- `src/modules/ndpa/` (`ndpa.module.ts`, `controllers/ndpa.controller.ts`, `controllers/ndpa-access-log.controller.ts`, `services/ndpa.service.ts`, `dto/ndpa.dto.ts`)

**Schema Changes:**
- `PscNdpaChecklistItem`: `id`, `pscId`, `itemKey` (`@@unique([pscId, itemKey])` — pre-seeded with standard NDPA 2023 controls: `DPO_DESIGNATION`, `PRIVACY_NOTICE`, `ESTATE_DPA_AGREEMENTS`, `GUARD_BIOMETRIC_CONSENT`, `ROPA_REGISTER`, `ACCESS_GRANT_CONTROLS`, `BREACH_RESPONSE_PLAN`, `ANNUAL_DPCO_AUDIT`), `title`, `ndpaSectionRef`, `status` (`COMPLIANT | IN_PROGRESS | NON_COMPLIANT | NOT_APPLICABLE`), `evidenceDocumentUrl?`, `dpoNotes?`, `lastReviewedAt?`, `nextReviewDue?`, `updatedByUserId?`, `updatedAt`.
- `PscNdpaRetentionDecision`: `id`, `pscId`, `estateId` (`@@unique([pscId, estateId])`), `rosterLogsRetentionDays` (`Int`, default `365`), `incidentLogsRetentionDays` (`Int`, default `730`), `auditEvidenceRetentionDays` (`Int`, default `1095`), `postTerminationAction` (`ARCHIVE_ENCRYPTED | ANONYMIZE | PURGE_AFTER_GRACE_PERIOD`), `gracePeriodDays` (`Int`, default `30`), `legalHoldActive` (`Boolean`, default `false`), `decisionRationale?`, `decidedByUserId`, `decidedAt`, `lastExecutedAt?`, `updatedAt`.
- `PscNdpaBreachIncident`: `id`, `pscId`, `estateId?`, `breachReference` (`@unique`), `title`, `discoveredAt`, `ndpcNotificationDeadline` (`discoveredAt + 72 hours`), `occurredAt?`, `severity` (`LOW | MEDIUM | HIGH | CRITICAL`), `affectedDataCategories` (`Json`), `estimatedDataSubjectsCount` (`Int`), `description`, `rootCause?`, `containmentMeasures?`, `requiresNdpcNotification` (`Boolean`), `reportedToNdpcAt?`, `ndpcSubmissionRef?`, `notifiedEstateAdminAt?`, `status` (`OPEN | CONTAINED | REPORTED_TO_NDPC | CLOSED`), `createdByUserId`, `createdAt`, `updatedAt`.

**Endpoints:**
- `GET /psc/ndpa/checklist` & `PATCH /psc/ndpa/checklist/:itemKey` — NDPA 2023 compliance checklist + overall readiness % score.
- `GET /psc/ndpa/retention`, `GET /psc/ndpa/retention/:estateId`, `PUT /psc/ndpa/retention/:estateId` — Per-estate data retention & post-termination purge/archive decisions.
- `GET /psc/ndpa/breaches`, `POST /psc/ndpa/breaches`, `GET /psc/ndpa/breaches/:id`, `PATCH /psc/ndpa/breaches/:id` — 72-hour NDPC breach register with computed `hoursRemainingTo72h` and `is72hWindowBreached` flags.
- `GET /psc/ndpa-access-log` — PSC-wide paginated & filterable view over `PscAccessAuditLog` (`estateId`, `accessResult`, `resourceRequested`, `performedBy`, `from`, `to`), complementing `/estates/:estateId/audit-trail`.

---

## 3. Recommended Delivery Phases

1. **Phase 1 — Core Security, Auth, RBAC & Uploads (Unblocks All Other Screens)**
   - Fix `JwtAuthGuard` `/psc/*` `:id` check + `ESTATE_ADMIN` route allowlist.
   - Add `PscRevokedToken`, `POST /auth/change-password`, `POST /auth/logout`.
   - Expand `UserRole` / `PscRole` (`INSPECTOR`, `HR_MANAGER`, `FINANCE_MANAGER`, `ESTATE_ADMIN`) + `/psc/inspectors`, `/psc/hr-users`, `/psc/finance-users`.
   - Implement `UploadsModule` (`/psc/uploads`, `/psc/uploads/batch`, `/psc/uploads/presign`).
2. **Phase 2 — Workforce Lifecycle: Recruitment, Leaves, Overtime & Welfare**
   - Implement `RecruitmentModule` (`/psc/candidates/*` + hire-to-guard conversion).
   - Implement `LeavesOvertimeModule` (`/psc/leaves/*`, `/psc/overtime/*` + roster conflict detection).
   - Implement `WelfareModule` (`/psc/welfare/medical-incidents/*`, `/psc/welfare/complaints/*`).
3. **Phase 3 — Nigerian Statutory Payroll Engine**
   - Extend `PscGuard` compensation/bank/PFA/TIN fields.
   - Implement `PayrollModule` (`/psc/payroll/runs/*`, payslips, NIBSS/Paystack bank CSV export, PAYE & PenCom ledgers).
4. **Phase 4 — Regulatory & Operational Controls: Firearms, SLA & NDPA 2023**
   - Implement `FirearmsModule` (`/psc/firearms/*`, ammunition stock ledger, inspections).
   - Implement `SlaModule` (`/psc/sla/*`, `/psc/sla-breaches/*` synced with `PscContract`).
   - Implement `NdpaModule` (`/psc/ndpa/checklist`, `/psc/ndpa/retention`, `/psc/ndpa/breaches` 72-hr tracker, `/psc/ndpa-access-log`).
5. **Phase 5 — Client CRM, Star Ratings, Inspector Feedback & OpenAPI Contract Sync**
   - Implement `ClientCrmModule` (`/psc/clients`, `/psc/estates`, `/psc/client-comms`, `/psc/client-ratings`) and `InspectorFeedbackModule` (`/psc/inspector-feedback`).
   - Register all new tags in [main.ts](file:///C:/Users/olana/OneDrive/Documents/ddsafe-PSC/src/main.ts#L90-L120), run `prisma generate`, add unit + e2e tests, export [openapi.json](file:///C:/Users/olana/OneDrive/Documents/ddsafe-PSC/openapi.json), and update [FRONTEND_INTEGRATION_GUIDE.md](file:///C:/Users/olana/OneDrive/Documents/ddsafe-PSC/FRONTEND_INTEGRATION_GUIDE.md).

---

## 4. Verification Strategy

- **Build & Type Safety:** `npm.cmd run build` (`prisma generate && nest build`) with zero TypeScript errors.
- **Unit & Guard Isolation Tests (`npm.cmd test`):**
  - Verify `JwtAuthGuard` allows `/psc/payroll/runs/:id`, `/psc/leaves/:id`, etc., for matching `pscId` while still blocking cross-tenant `pscId` spoofing (`403`) and revoked tokens after `POST /auth/logout` (`401`).
  - Unit-test Nigerian PAYE graduated bands, CRA relief, 8%/10% PenCom split, and 72-hour NDPA deadline math.
  - Unit-test upload MIME + magic-byte validation rejecting disguised executables/scripts.
- **E2E & OpenAPI Verification (`npm.cmd run test:e2e` & `npm.cmd run docs:export`):**
  - End-to-end Supertest suite covering all 11 new endpoint families and verifying `openapi.json` includes every new route and DTO schema.

---

## 5. Open Decisions to Confirm Before Implementation

1. **File Storage Provider:** Should `UploadsModule` target **AWS S3 / Cloudflare R2** via `@aws-sdk/client-s3` (using env vars `STORAGE_S3_BUCKET`, `STORAGE_S3_ENDPOINT`, `STORAGE_PUBLIC_BASE_URL` + local fallback), or **Cloudinary**?
2. **Identity Service Change-Password / Logout Endpoints:** Does `ddsafe-identity-service` already expose `POST /v1/auth/password/change` and `POST /v1/auth/logout` for RS256-linked users, or should `ddsafe-psc` verify current credentials via `/v1/auth/login` and enforce token revocation locally via `PscRevokedToken` until Identity Service adds them?
3. **Exact Frontend Route Sub-Paths:** If the PSC frontend codebase already hardcodes exact sub-paths (for example `/psc/payroll/runs` vs `/psc/payroll`, or `/psc/ndpa/checklist` vs `/psc/ndpa/checklists`), share the frontend API service file(s) or path list so we match every URL 1:1 without needing frontend edits.
