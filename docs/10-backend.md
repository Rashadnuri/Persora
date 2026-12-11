# 10 — Backend implementation

Status: implemented and tested against PostgreSQL 16 locally, on 2026-12-11. Sections 7 and 8 list
what is **not** verified and what is **not** built. Nothing here has run against a real Supabase
project yet.

## 1. Architecture as built

```
Browser / mobile ── HTTPS ──> Next.js route handlers (src/app/api/**)
                               │  route() wrapper: request id → verify JWT (jose) → CSRF origin check
                               │  → rate limit (Postgres) → Zod validation → service → repository
                               │
                               ├─ Supabase Auth (sign-up / sign-in / recovery)  via @supabase/ssr, httpOnly cookies
                               ├─ Supabase Storage (signed URLs only, after a DB access check)
                               └─ Postgres as role presora_app (LOGIN, NOINHERIT, no BYPASSRLS, no table grants)
                                    per request:  BEGIN; set_config(request.jwt.claims = verified claims);
                                                  SET LOCAL ROLE authenticated | anon;  … ; COMMIT
```

* **The security boundary is the database.** Every query runs as `authenticated`/`anon` with the
  verified token's claims, so the same RLS policies apply as to any Supabase client. The app role
  cannot read a table on its own, and there is no service-role database connection in the app.
* **Roles are never taken from the client or the token.** Tokens are accepted only with
  `role = authenticated`. `service_role` and anon tokens are refused, and only a minimal claim set
  (`sub, role, aal, email, session_id, exp`) is forwarded. Permissions come from
  `organization_members`/`member_roles` → `role_permissions` (and `child_guardians` for parents).
* **All money mutations are SQL functions** (`SECURITY DEFINER`, permission-checked, audited).
  Client `INSERT/UPDATE/DELETE` on finance, membership and invitation tables is revoked.
* Next.js 16 conventions: `src/proxy.ts` (formerly middleware) only refreshes the Supabase session
  cookie. Route handlers receive `params` as a Promise.

### Source layout

| Path | Purpose |
|---|---|
| `src/server/env.ts` | Zod-validated configuration; missing config → 503, never fake data |
| `src/server/db/client.ts`, `db/rls.ts` | `postgres` pool (int8 → safe integers, camelCase); `withRls()` transaction |
| `src/server/auth/*` | JWT verification (HS256 secret or JWKS), actor resolution (Bearer or cookie), Supabase Auth client bound to the request's cookies, redirect sanitising |
| `src/server/http/*` | `route()` wrapper, envelope, error mapping, pagination/sort/search, rate limiting, path-id validation |
| `src/server/validation/*` | Zod schemas for every body and query |
| `src/server/repositories/*` | SQL only; every function takes the RLS-scoped transaction |
| `src/server/services/*` | Orchestration: `/me`, invoice creation in one transaction, receipts, Storage signing |
| `src/app/api/v1/**`, `src/app/api/auth/**`, `src/app/auth/confirm` | Thin route handlers |

## 2. Migrations (`supabase/migrations`, apply in order)

| # | File | Contents |
|---|---|---|
| 0100–1200 | `…010000` → `…120000` | The approved schema (`docs/sql/schema.sql`, split verbatim): extensions, enums and helpers; identity, reference data and tenancy; marketplace; structure, children and enrollment; daily operations; finance ledger; communication, reviews and platform; authorization helpers; RLS; triggers, audit and immutability; base finance RPCs; seeded roles and permissions |
| 1300 | `people_curriculum_soft_delete` | teachers, subjects, weekly `lesson_schedules` (GiST exclusion: no classroom or teacher double-booking), `lessons` and `generate_lessons()`; `deleted_at` on 6 tables; `no_delete` triggers on history tables; restrictive `not_deleted` policies; `v_public_teachers` (opt-in only) |
| 1400 | `access_invitations_enrollment` | `create_organization` (verified users only), `assign_role`/`revoke_role`/`remove_member` (rank rules: no self-change, admin cannot touch owners, last owner protected), invitations (SHA-256-hashed one-time tokens, verified matching address on accept), `enroll_child` (capacity, overlap), platform-admin moderation RPCs |
| 1500 | `finance_engine` | Draft/line/void RPCs, monthly generation (idempotent, enrollment and sibling discounts), late fees (no fee-on-fee), guardian-reported payments, reject, credit application, allocation guards, `v_payment_credits`, `v_child_balances`, `finance_reconciliation()` |
| 1600 | `kindergarten_media` | Moderated gallery tables: per-child consent (append-only), review workflow (four-eyes for identifiable children), private and public buckets, `v_public_media` |
| 1700 | `storage` | Buckets with size/MIME limits; `private.storage_allowed()` per bucket; `can_access_object()`; `storage.objects` policies |
| 1800 | `rate_limit_app_role` | `presora_app` role; Postgres fixed-window rate limiter; `service_role` may evaluate private helpers |
| 1900 | `soft_delete_rpc` | `soft_delete_record(table, id, reason)`: allow-listed tables, same permission as the table's write policy, audited, 404 to other tenants |
| 2000 | `invoice_status_view_for_guardians` | Fix: guardians saw no rows in `v_invoice_status` (it joined `branches`) |
| 2100 | `attendance_integrity` | Fix: attendance must match an enrollment covering the date (blocks cross-classroom IDOR); no future dates |
| 2200 | `draft_totals_and_balance_visibility` | Draft totals stay current; `v_child_balances` only for finance viewers |

Migrations 2300–2600 (integration workflows, reference data, contact and menus, console reads) are
described in [11-integration.md](11-integration.md).

Fixes 2000–2200 were found by the API integration tests and are now covered by SQL tests too.

## 3. RLS policy summary

All **70** public tables have RLS **enabled and forced**. There are **138** policies (11 restrictive)
plus **7** on `storage.objects`. Helper predicates are `SECURITY DEFINER` functions with an empty
`search_path`: `private.has_perm(org, perm, branch)`, `has_classroom_perm`, `has_child_perm`,
`guardian_can(child, view|reports|finance|pickup)` and `is_platform_admin`.

| Area | Who can read | Who can write |
|---|---|---|
| Organizations, branches | members; platform admins | owner/admin; status changes only through admin RPCs |
| Members, roles, invitations | `staff.read` / `staff.manage`; self | **RPC only** (rank-checked) |
| Children | staff with `child.read` (teachers: own classrooms only); linked guardians (`view`) | `child.manage` on the branch; archive via `soft_delete_record` |
| Guardians, links | `guardian.read`; self; co-guardians of the same child | `guardian.manage` |
| Attendance | classroom `attendance.read`; guardians (`view`) | classroom `attendance.write`, plus a trigger requiring a matching enrollment |
| Daily reports, development, lessons | classroom perms; guardians only when published / shared | classroom perms |
| Invoices, lines, payments, allocations | `finance.read` (branch scope); guardians with `can_view_finance` (issued invoices only) | **RPC only**; issued invoices and payments are immutable; void/reject instead of delete |
| Balances (`v_child_balances`) | `finance.read`; guardians with finance access | — |
| Audit log | `audit.read` | triggers and RPCs only; no update or delete |
| Storage | `can_access_object()` per bucket: child documents (staff `child.manage`, the child's guardians), daily media (authors; guardians only for published reports; uploads need internal-portal consent), finance documents (`finance.read`, the paying guardian; no deletes), teacher documents | same function, `write` action |
| Soft-deleted rows | hidden from every client by the restrictive `not_deleted` policies | — |

## 4. API

Base path `/api/v1`. Authentication is `Authorization: Bearer <Supabase access token>` or the
Supabase session cookie. Cookie-authenticated writes require a same-origin `Origin` header.
JSON in and out; bodies are limited to 64 KiB; responses are never cached.

```
200/201  { "data": …, "meta"?: { "page", "pageSize", "total", "pageCount" } }
4xx/5xx  { "error": { "code", "message", "requestId", "details"? } }
```

| Code | HTTP | Meaning |
|---|---|---|
| `UNAUTHENTICATED` | 401 | no, invalid or expired token |
| `FORBIDDEN` | 403 | RLS or permission refusal; `details.rule` e.g. `BH_MFA_REQUIRED` |
| `EMAIL_NOT_VERIFIED` | 403 | action needs a verified e-mail or phone |
| `NOT_FOUND` | 404 | also returned for records the caller may not see (no existence oracle) |
| `CONFLICT` | 409 | unique or overlap violations, duplicate slug, full classroom |
| `VALIDATION_FAILED` | 422 | `details: [{ path, message }]` |
| `BUSINESS_RULE` | 422 | `details.rule` = `BH_*` code, e.g. `BH_ALLOCATION_EXCEEDS_BALANCE` |
| `UNSUPPORTED_MEDIA_TYPE` / `PAYLOAD_TOO_LARGE` | 415 / 413 | |
| `RATE_LIMITED` | 429 | `Retry-After` header |
| `BACKEND_NOT_CONFIGURED` / `UPSTREAM_UNAVAILABLE` | 503 | missing config; database, Auth or Storage unreachable |

List endpoints accept `page` (default 1), `pageSize` (≤100, default 25), `q` (accent-insensitive
Azerbaijani search) and `sort=<key>` / `sort=-<key>` from a whitelist, plus the filters listed below.

### Auth (`/api/auth`, rate-limited, same-origin only)

| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/sign-up` | `{ email, password(≥10), fullName, next? }` | 202, same answer for existing addresses; sends a verification e-mail |
| POST | `/sign-in` | `{ email, password }` | sets httpOnly session cookies; per-IP and per-account limits; one generic error |
| POST | `/sign-out` | — | 204 |
| POST | `/password/reset` | `{ email }` | 202 (no enumeration) |
| POST | `/password/update` | `{ password }` | needs a session (including a recovery session) |
| GET | `/auth/confirm?token_hash&type&next` | — | e-mail link target; verifies the OTP, sets the session, redirects to a same-site path |

### Identity, organizations, access

| Method | Path | Permission (enforced in DB) |
|---|---|---|
| GET | `/me` | caller: profile, memberships and roles, guardianships, platform roles |
| POST | `/organizations` `{ slug, displayName, branchName, cityId?, districtId? }` | verified account; creator becomes owner; status `pending_verification` |
| GET | `/organizations/:orgId/members` | `staff.read` |
| DELETE | `/organizations/:orgId/members/:memberId` | rank rules; last owner protected |
| POST | `/organizations/:orgId/members/:memberId/roles` `{ role, branchId? }` | `staff.manage`, strictly higher rank; only owners grant owner; never self |
| DELETE | `/member-roles/:id` | same |
| GET / POST | `/organizations/:orgId/invitations` `{ kind: staff\|guardian, email?\|phone?, role?, branchId?, guardianId?, teacherId? }` | `staff.manage` / `guardian.manage`; the token is returned once |
| DELETE | `/invitations/:id` | same |
| POST | `/invitations/accept` `{ token }` | verified address must match |

### Children and attendance

| Method | Path | Notes |
|---|---|---|
| GET | `/organizations/:orgId/children` | filters `status, branchId, classroomId`; sort `last_name, first_name, birth_date, created_at` |
| POST | `/organizations/:orgId/children` | `child.manage` |
| GET / PATCH / DELETE | `/children/:id` | DELETE = audited archive |
| POST | `/children/:id/enrollments` `{ classroomId, feePlanId?, startsOn }` | capacity and overlap checks |
| GET | `/children/:id/balance` | finance viewers only |
| GET | `/classrooms/:id/attendance?date=` | roster plus that day's records; `attendance.read` |
| PUT | `/classrooms/:id/attendance` `{ date, records: [{ childId, status, note? }] }` | idempotent upsert, one transaction |

### Finance (integer minor units; `AZN` default; the platform never collects money)

| Method | Path | Notes |
|---|---|---|
| GET | `/organizations/:orgId/invoices` | filters `status=draft\|open\|partially_paid\|overdue\|paid\|void, childId, branchId, dueFrom, dueTo`; sort `due_date, issue_date, total_minor, balance_minor, number, created_at` |
| POST | `/organizations/:orgId/invoices` `{ childId, periodStart?, periodEnd?, dueDate?, notes?, lines?: [{ kind, description, quantity:"1.5", unitAmountMinor }], issue? }` | one-time fee or invoice; atomic |
| POST | `/organizations/:orgId/invoices/generate` `{ period:"YYYY-MM-01", branchId?, issue? }` | recurring tuition; idempotent; sibling discount |
| POST | `/organizations/:orgId/invoices/late-fees` `{ asOf }` | late-fee records per fee-plan policy; idempotent |
| GET / DELETE | `/invoices/:id` | detail with lines and allocations; DELETE discards drafts only |
| POST | `/invoices/:id/lines`, DELETE `/invoice-lines/:id` | drafts only |
| POST | `/invoices/:id/issue` | gapless number, audit |
| POST | `/invoices/:id/void` `{ reason }` | refused while payments are allocated |
| GET / POST | `/organizations/:orgId/payments` | staff record a payment received outside the platform, with optional allocations (partial or overpayment) |
| POST | `/payments/report` `{ childId, methodId, amountMinor, paidOn, reference?, invoiceId? }` | guardian; stays pending until staff confirm |
| GET | `/payments/:id` | |
| POST | `/payments/:id/confirm` · `/reject {reason}` · `/void {reason}` | `void` requires MFA (aal2) |
| POST | `/payments/:id/apply-credit` `{ invoiceId, amountMinor }` | uses the unallocated remainder |
| GET | `/payments/:id/receipt` | confirmed (or later voided) payments only |
| GET | `/organizations/:orgId/balances` | `onlyOverdue, branchId, q`; sort `outstanding_minor, overdue_minor, credit_minor` |
| GET | `/organizations/:orgId/credits?childId` | overpayments not yet applied |
| GET | `/organizations/:orgId/finance/reconciliation` | `{ consistent, issues[] }` |

### Files

| Method | Path | Notes |
|---|---|---|
| GET | `/files/download-url?bucket&path` | DB check as the caller; then a 60-second signed URL (public URL for `listing-media`); 404 when not allowed |
| POST | `/files/upload-url` `{ bucket, folder, contentType, byteSize }` | per-bucket MIME and size limits; the server picks a random uuid file name; DB write check; one-time signed upload URL |

`GET /health` checks the database round trip.

## 5. Security controls

| Requirement | Implementation |
|---|---|
| RLS, no bypass | App role without BYPASSRLS or grants; every query in `withRls()`; no service-role DB access |
| Server-side authorization | RLS plus permission checks inside every RPC; client role checks are never trusted |
| Validation | Zod on every body, query and path id; SQL CHECKs and triggers as the second layer |
| Rate limiting | Postgres-backed fixed windows: writes 300/min per user; sign-in 10 per 5 min per IP and 5 per account; sign-up, reset, invitations, payment reports, file URLs |
| Secure sessions | httpOnly + SameSite=Lax (+ Secure in production) cookies; JWT signature, issuer, audience and expiry verified; refresh in `proxy.ts`; MFA (`aal2`) required to void payments |
| CSRF | Same-origin `Origin` required for cookie-authenticated writes and for all auth endpoints |
| IDOR | Every id resolves through RLS; other tenants get 404; composite FKs tie child rows to their organization; attendance and allocation guards |
| No privilege escalation | Rank rules; no self-grants; `service_role`/anon tokens refused; minimal claims forwarded |
| Uploads | MIME/size allow-lists in API and bucket config; server-generated uuid names; per-object DB authorization; private buckets with 60 s signed URLs |
| Audit | `audit_log` via triggers and RPCs (actor, request id, before/after); append-only |
| Finance integrity | Integer minor units (`bigint`, JS safe integers, decimal-string quantities); immutable issued invoices and payments; void/reject with reasons; reconciliation |
| Privacy | 404 instead of 403 for foreign records; no account enumeration; token hashes never returned; soft-deleted rows hidden |

## 6. Tests and results

Run locally (PostgreSQL 16; no Docker or Supabase stack needed):

```
sudo -u postgres scripts/db/test.sh                  # migrations + SQL suites
sudo -u postgres scripts/db/seed-api-test.sh         # DEMO fixtures + local presora_app password
npm test                                             # unit tests
npm run test:integration                             # API tests (re-run seed first: they write data)
```

Results on 2026-12-11:

| Suite | Result |
|---|---|
| SQL `00_baseline_rls` … `70_curriculum_rate_limit_app_role` (8 files) | **319 checks passed**, 0 failed |
| Vitest unit (errors, envelope, pagination, validation and money, JWT, CSRF, IP, redirects) | **29 passed** |
| Vitest API integration (tenant isolation and IDOR, parent and teacher access, finance flows, invitations and roles, files, auth endpoints, cookie sessions) | **51 passed** |
| `tsc --noEmit`, `eslint .`, `next build` | pass; 0 lint errors (6 pre-existing warnings in frontend forms) |
| Manual HTTP smoke test of the built server | health, 401 envelope, guardian-scoped list, 415 |

**Test doubles:** Supabase Storage's signing API is replaced in tests (`setStorageSignerForTesting`).
The authorization decision before signing is real. The `auth` and `storage` schemas are a local
stub (`supabase/tests/harness/supabase-stub.sql`) that mimics Supabase's `auth.uid()`/`auth.jwt()`.
Auth endpoints run against an unreachable Auth server, and the tests assert they answer 503.

## 7. Not verified

* No run against a real Supabase project: GoTrue sign-up, sign-in, recovery, e-mail templates
  and the `@supabase/ssr` cookie refresh in `proxy.ts`; Storage signed URL creation and upload;
  JWKS verification with asymmetric keys. Docker images and the Supabase CLI stack were not
  reachable from the build environment.
* The real `storage.objects` RLS on Supabase. It was tested only against the stub tables.
* Load, concurrency and pooler (port 6543) behaviour.

## 8. Remaining issues and gaps

* **Superseded by the integration stage:** auth pages, the live parent portal, the kindergarten
  workspace and the platform console now exist and run on this database. See
  [11-integration.md](11-integration.md) for current status and results.
* **API coverage.** Endpoints exist for identity, organizations, members, invitations, children,
  enrollment, attendance, finance and files. The database supports, but no endpoint yet exposes:
  daily reports, development records, menus, messages and announcements, lessons and timetable,
  listings and reviews moderation, fee-plan and discount settings, guardians CRUD,
  media consent, the media gallery and its review workflow, audit-log reading and exports.
* **Media gallery feature** (requested earlier): the database layer (1600) and SQL tests exist.
  The public gallery UI, lightbox and video modal, the dashboard Media Manager and the publish
  worker that creates public derivatives are **not implemented**.
* **Receipts and invoices** are served as JSON. PDF generation into `finance-documents` is not built.
* **No background jobs:** e-mail/SMS delivery of invitation tokens (the API returns the token to
  the inviter), the notification outbox, scheduling of monthly generation and late fees, and the
  media storage queue.
* `issue_invoice` defaults issue and due dates with the `Asia/Baku` zone rather than the branch zone.
* Integration tests write to the test database; re-seed before each run.
* Rate limiting needs a periodic cleanup of `private.rate_limits` beyond the built-in opportunistic delete.
