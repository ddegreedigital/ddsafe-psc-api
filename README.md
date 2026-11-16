# DDSafe PSC Multi-Site Platform Backend

Backend REST API for Private Security Companies (PSCs) managing multiple estate security contracts, guards, shifts, deployments, incidents, audits, client reports, and billing. Built with **NestJS**, **TypeScript**, and **OpenAPI (Swagger)**.

---

## 🚀 Quick Start

### 1. Installation
```bash
npm install
```

> **Windows PowerShell Note:** If script execution is blocked on your system (`PSSecurityException`), run once in PowerShell:
> ```powershell
> Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
> ```
> Or invoke commands using `npm.cmd`.

### 2. Run the Development Server
```bash
npm run start:dev
```
The server will start on `http://localhost:5000/api/v1`.

### 3. Build for Production
```bash
npm run build
npm run start:prod
```

---

## 📚 API Documentation for Frontend Developers

* 📖 **Comprehensive Step-by-Step Integration Guide:** [FRONTEND_INTEGRATION_GUIDE.md](FRONTEND_INTEGRATION_GUIDE.md) *(Includes exact payloads, screen workflows, TypeScript Axios client, and Paystack integration)*
* **Interactive Swagger UI:** [http://localhost:5000/api/docs](http://localhost:5000/api/docs)
* **Raw OpenAPI JSON Spec:** [http://localhost:5000/api/docs-json](http://localhost:5000/api/docs-json)

### Static OpenAPI Export for FE Client Generation
To generate/update the local `openapi.json` file for frontend type generators (e.g. `openapi-typescript` or `orval`):
```bash
npm.cmd run docs:export
```
This generates `openapi.json` in the project root.

---

## 🛡️ Core Security & Access Control

1. **Role-Based Access Control (RBAC):**
   * `PSC_SUPER_ADMIN`: Entire PSC company management.
   * `SUPREME_GUARD`: Cross-estate operations for all currently authorized estates.
   * `SUPER_GUARD`: Single-estate supervision.
   * `GUARD`: Front-line estate guard.
   * `ESTATE_ADMIN`: Estate administration & access grants.
   * `D_DEGREE_INTERNAL_ADMIN`: Platform-level administration.

2. **Estate Grant Isolation Guard (`EstateGrantGuard`):**
   Every operational request across estates enforces:
   * The grant has not been revoked.
   * The grant has not expired.
   * The grant scope permits the requested resource (`guards`, `patrol`, `incidents`, `sos_location`).
   * The requested estate matches the estate in the grant.
   * Authenticated user holds the required PSC role.

3. **Strict Data Blacklisting:**
   PSC-scoped access is unconditionally blocked from:
   * `/wallet` (resident wallets)
   * `/levies` (estate levies)
   * `/community/*` (community hub content)
   * Full `/kyc` records

---

## 📂 Project Structure

```text
src/
├── app.module.ts
├── main.ts                        # Bootstrap, global pipes, filters, Swagger
├── common/
│   ├── decorators/                # @Roles, @RequireScope, @CurrentUser
│   ├── dto/                       # ApiResponseDto, ApiErrorDto, PaginationQueryDto
│   ├── enums/                     # UserRole, GrantScope, Status, Employment, Billing
│   ├── filters/                   # AllExceptionsFilter
│   └── guards/                    # RolesGuard, EstateGrantGuard
└── modules/
    ├── health/                    # GET /api/v1/health
    ├── psc-company/               # Steps 1-3: Registration, eligibility, activation
    ├── workforce/                 # Step 4: Guard profiles, self-onboard, licence compliance, equipment, scorecards
    ├── service-catalog/           # Step 5 (line 163): Service tiers & pricing models
    ├── contracts/                 # Steps 5 & 17: Estate contracts, SLAs, renewal, termination
    ├── sites/                     # Step 6: Site onboarding, security posts, checkpoints
    ├── grants/                    # Steps 7 & 18: Estate grants, scopes, revocations
    ├── portfolio/                 # Step 8: Authorized client portfolio
    ├── roster/                    # Step 9: Shift scheduling & double-booking prevention
    ├── operations/                # Step 11: Supreme Guard cross-estate live operations
    ├── incidents/                 # Step 12: Internal incident reporting & dispatch (legacy Guard SOS deprecated)
    ├── psc-integration/           # Server-to-server Estate API client & sync outbox (company, members, sites)
    ├── psc-sos/                   # Estate access requests, site-details sync, and Supreme Guard SOS backup inbox
    ├── standby-pool/              # Step 13: Eligible unassigned guards & rapid replacement
    ├── audits/                    # Step 14: Quality audits, inspections & corrective actions
    ├── reports/                   # Step 15: Client service reports with strict isolation
    ├── billing/                   # Step 16: Invoicing from contract terms, VAT & payments
    ├── access-audit/              # Step 18: Estate Admin audit trail (allowed & denied attempts)
    └── admin/                     # Platform internal admin: verify overrides, suspensions
```

---

## 🧪 Testing

### 1. Unit Test Suite (Isolated Business Logic)
```bash
npm test
```
Runs unit test suites across workforce eligibility, contract renewal/termination, roster double-booking collision detection, incident workflows, and billing VAT calculations.

### 2. End-to-End Acceptance Test (Section 6 Full Lifecycle)
```bash
npm run test:e2e
```
Runs the end-to-end acceptance suite in `test/acceptance-flow.e2e-spec.ts` covering all **20 acceptance criteria** from Section 6 of the spec:
1. Registration in `PENDING_VERIFICATION`.
2. Admin verification & 3-estate eligibility check.
3. Multi-site product activation.
4. Workforce creation with licence validity check.
5. Contract & site profile creation without immediate operational access.
6. Estate Admin grant approval.
7. Authorized estate appearing in portfolio.
8. Shift allocation with double-booking collision prevention.
9. Supreme Guard cross-estate oversight.
10. Guard SOS trigger with `CRITICAL` severity.
11. Operations routing to incident feed.
12. Backup guard dispatch and resolution.
13. Audit inspections and corrective action tickets.
14. Client-specific service report with cross-estate data leak prevention.
15. Invoice calculation with 7.5% VAT and duplicate prevention.
16. Contract termination flow.
17. Instant grant revocation.
18. Historical audit preservation.
19. Estate Admin audit trail inspection.
20. Automatic logging of denied access attempts.

---

## 🤝 Handover for Frontend Developers

0. **Read the Full Integration Manual:** Open [FRONTEND_INTEGRATION_GUIDE.md](FRONTEND_INTEGRATION_GUIDE.md) for end-to-end screen workflows, TypeScript code snippets, and error handling.
1. **Start the API:** Run `npm.cmd run start:dev` (runs on `http://localhost:5000/api/v1`).
2. **Explore Swagger UI:** Open [http://localhost:5000/api/docs](http://localhost:5000/api/docs).
3. **Generate Frontend Types:** Import `./openapi.json` into your frontend code generation tool (e.g. `openapi-typescript` or `orval`).
4. **Seed Test Accounts:** Run `npm.cmd run seed`
   - Active Verified PSC ID: `psc-secureforce-001` (Email: `admin@secureforce.ng` / `SecureP@ssw0rd2026`)
   - Supreme Guard: `supreme.guard@secureforce.ng` / `SecureP@ssw0rd2026`
   - Active Estate ID: `estate-oderasafe`
   - Seeded Contract ID: `contract-oderasafe-001`
   - Seeded Guard ID: `guard-seed-001`
   - Seeded Site ID: `site-oderasafe-001`
