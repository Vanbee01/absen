# Multi-tenant SaaS readiness audit

Date: 2026-12-03
Repository: Vanbee01/absen
Base commit audited: 414e1ec6e900df528d2f7fac7ae0d2aa0ef6171d

## Executive summary

The current application is a single-company HRIS backed by one SQLite database. It is not safe to expose company self-registration or multiple customer workspaces until tenant isolation is implemented end-to-end. This audit branch intentionally contains documentation only; it does not change runtime code, production data, or deployment configuration.

## Findings confirmed from source

1. `db/schema.sql` has no `companies` table and no `company_id` columns. The employee, attendance, leave, payslip, notification, holiday, shift, settings, and deletion-audit data are currently global to one workspace.
2. `company_settings` is constrained to the singleton row `id = 1`; server helpers read it globally using `WHERE id = 1`.
3. `src/server/auth.ts` JWT claims currently contain `sub`, `uid`, `email`, and `role`, but no tenant/workspace identifier. Its fallback JWT secret is randomly generated at process start if `JWT_SECRET` is missing/too short, which invalidates sessions after restart and must be rejected for production SaaS.
4. `src/shared/types.ts` currently defines only `admin` and `employee` roles. Existing admin permissions are therefore not yet split into owner, HRD, supervisor, and employee permissions.
5. `src/server/database.ts` initializes a single SQLite file at `.data/nusakerja.db`, seeds a Tangcity Mall company setting, and inserts sample employee accounts when the employee table is empty. The current seeding behavior must be carefully separated from public registration and production onboarding.
6. Asset signatures currently identify an owner employee but do not encode a tenant. Private file access must also verify the authenticated user's tenant and employee authorization.
7. The UI currently selects the admin or employee workspace after a successful login; it has no public company registration, company selection, tenant join/invitation, or platform-admin onboarding flow.

## Required implementation sequence

### Phase 0 — safety and inventory
- Back up the persistent `/app/.data` volume and verify restore before any production migration.
- Inventory every SQL statement and route in `server.ts`, including indirect helper queries, exports, PDFs, signed assets, and deletion cascades.
- Create migration tests against a copy of a representative legacy database, not the live volume.

### Phase 1 — tenant data model
- Add `companies` and a membership/role model.
- Add `company_id` to every tenant-owned table, including employees, attendance, leave, payslips, settings, holidays, shifts, notifications, and deletion audit records.
- Replace singleton settings and globally unique employee identifiers with tenant-scoped uniqueness where appropriate.
- Migrate all existing Tangcity Mall rows into one company while preserving primary keys, foreign-key relationships, file references, and audit history.
- Use transactions, idempotent schema versioning, and explicit pre/post migration row-count checks. Never drop or reset the existing database.

### Phase 2 — authentication and authorization
- Put a server-derived `companyId` and membership role in authenticated session/JWT claims.
- Never accept a tenant ID from request bodies or query parameters as authorization.
- Enforce tenant predicates on every read/write, including joins, reports, searches, exports, payroll, attendance, shift schedules, holidays, uploads, and file downloads.
- Introduce owner, HRD, supervisor, and employee permissions with deny-by-default route authorization.
- Require a stable, sufficiently strong `JWT_SECRET`; fail startup rather than silently generating a new production secret.
- Public self-registration may create only a company owner. Platform super-admin access must use a private bootstrap process, never public signup.

### Phase 3 — onboarding and product UI
- Add neutral SaaS landing page, company registration, company login, workspace settings, and employee invitation/join codes.
- Keep Tangcity Mall's name, logo, settings, employees, and existing data inside its own workspace.
- Add a separately protected platform super-admin console for company lifecycle/support, with audit logging.

### Phase 4 — release gates
- Automated tests for legacy migration, rollback, registration, duplicate email/company slug, role matrix, and cross-tenant GET/POST/PUT/PATCH/DELETE isolation.
- Test tenant isolation for signed photos/attachments, PDFs, CSV/Excel exports, and permanent employee deletion.
- Run lint, unit/integration tests, and production build.
- Deploy only to an isolated preview/staging environment first; inspect migration behavior and restore procedure before any production rollout.

## Release blocker

Do not merge or deploy a partial tenant implementation. A registration page without server-side tenant scoping would expose employee and payroll data across companies. Production remains unchanged by this audit.
