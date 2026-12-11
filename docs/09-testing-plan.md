# 09 — Testing Plan

## 1. Strategy

The highest-risk failures for this product are **data leaking across tenants/families** and **wrong money
state**. The test pyramid is therefore weighted toward the database, where those rules live.

```
            ┌───────────────┐   E2E (Playwright): ~25 critical journeys, 3 viewports, az + ru
           ┌┴───────────────┴┐  Integration: server actions against local Supabase (real RLS)
          ┌┴─────────────────┴┐ Component: RTL + Storybook interaction tests for L2/L3 components
         ┌┴───────────────────┴┐ Unit: zod schemas, money/date utils, mappers, permission helpers
        ┌┴─────────────────────┴┐ Database: pgTAP — RLS matrix, RPC invariants, constraints, triggers
```

| Layer | Tooling | Runs |
|-------|---------|------|
| Database | pgTAP via `supabase test db` (starting from `docs/sql/rls-smoke-test.sql`) | Every PR |
| Unit | Vitest | Every PR |
| Component | Vitest + React Testing Library; Storybook (+ interaction tests) | Every PR |
| Integration | Vitest + local Supabase (`supabase start`), seeded fixtures, real JWTs per persona | Every PR |
| E2E | Playwright (`--trace off` by default) on Vercel preview + Supabase branch | Every PR (smoke), nightly (full) |
| Accessibility | `@axe-core/playwright` on key pages; manual SR pass per release | PR + release |
| Visual | Playwright screenshots for design-system stories per surface & locale (incl. ru +40 % pseudo-locale) | PR (changed stories) |
| Performance | Lighthouse CI budgets (marketplace), k6 for search & roll-call RPCs | Nightly / pre-release |
| Security | Dependency audit, secret scan, ZAP baseline on preview, SQL lint for definer functions | PR / weekly |

## 2. Test personas & fixtures

Deterministic fixture set (`supabase/tests/fixtures.sql`), all names prefixed `DEMO —`:
- **Org A** (2 branches, 3 classrooms) and **Org B** (1 branch) — for cross-tenant tests.
- Users: owner A, admin A (branch-scoped to A1), branch manager A2, admissions A, accountant A, teacher A (classroom 1),
  assistant A (classroom 2), owner B, guardian G1 (primary, finance), guardian G2 (secondary, no finance),
  guardian G3 (children in **both** Org A and Org B), user who is teacher in A and guardian in B,
  platform super admin, moderator, support, anonymous.
- Suspended member, suspended organisation, archived child, ended enrolment variants.

## 3. RLS test matrix (pgTAP)

For **every table**, for **every persona**, assert SELECT/INSERT/UPDATE/DELETE outcomes. Generated from a
declarative spec (`supabase/tests/rls-spec.yaml`) so new tables cannot be added without matrix entries
(CI check compares spec tables with `pg_tables`).

Mandatory scenarios (already proven in the smoke test where marked ✔):

| # | Scenario | Expected |
|---|----------|----------|
| 1 | Owner B reads Org A children / invoices / orgs ✔ | 0 rows |
| 2 | Teacher reads children outside assigned classroom ✔ | 0 rows |
| 3 | Teacher writes attendance in other classroom ✔ | `42501` |
| 4 | Teacher reads invoices ✔ | 0 rows |
| 5 | Teacher calls `record_payment` (definer RPC) ✔ | `42501` |
| 6 | Guardian without `can_view_finance` reads invoices ✔ | 0 rows |
| 7 | Guardian reads other families' children ✔ | 0 rows |
| 8 | Guardian reads draft invoices or draft daily reports | 0 rows |
| 9 | Guardian with link in Org A but not Org B sees only Org A data for that child | scoped |
| 10 | Branch-scoped admin reads other branch's finance | 0 rows |
| 11 | Suspended member reads anything in org | 0 rows |
| 12 | Suspended org: staff write fails, read works | as described |
| 13 | Admin tries to grant `owner` / wider scope | `BH_FORBIDDEN` |
| 14 | Removing last owner | rejected |
| 15 | Org member updates `organizations.status` or listing to `published` | denied |
| 16 | Anon reads unpublished listings / children ✔ | 0 rows |
| 17 | Platform moderator reads child records | 0 rows |
| 18 | Non-participant reads conversation messages | 0 rows |
| 19 | Storage: guardian w/o media consent gets signed URL for child media | denied |
| 20 | Review submitted by non-enrolled user / second review | rejected |

## 4. Finance invariant tests

| # | Invariant | Status |
|---|-----------|--------|
| F1 | Issue assigns sequential per-org/year number; totals = sum of lines (discount negative) | ✔ smoke |
| F2 | Only confirmed payments change `paid_minor` | ✔ smoke (confirmed path); add pending path |
| F3 | Allocation > invoice balance rejected | ✔ smoke |
| F4 | Sum of allocations > payment amount rejected | to add |
| F5 | Issued invoice amounts immutable; void is final | ✔ smoke (immutable) |
| F6 | Void payment requires aal2 + reason; balance restored after void | ✔ (aal2) / to add (restore) |
| F7 | Concurrent confirmations on same invoice never over-allocate (parallel sessions test) | to add |
| F8 | Concurrent issue never duplicates numbers (100 parallel issues) | to add |
| F9 | Bulk invoice run idempotent per (enrollment, period) | to add |
| F10 | Derived status: open / partially paid / paid / overdue at timezone boundary (23:59 vs 00:01 Asia/Baku) | to add |
| F11 | Payments/allocations/audit cannot be deleted | to add |
| F12 | Guardian `report_payment` always lands `pending_confirmation` | to add |
| F13 | Property-based test (fast-check) on allocation helper: random payments/invoices never produce negative balances | to add |

## 5. Unit & integration focus
- Zod schemas: daily report entries, localized text maps, money input parsing (`1 250,50` / `1250.5`).
- `az_fold` parity between SQL and TS implementations (shared test vectors).
- Date utilities: business day in branch timezone, ISO week, DST-free Baku assumptions verified.
- `createAction`: unauthenticated → `UNAUTHENTICATED`; zod failure → field errors; PG error mapping table.
- Notification recipient resolution respects guardian flags & preferences; outbox idempotency; retry/backoff schedule.
- Invitation acceptance: expired, revoked, mismatched phone, reused token.
- CSV import: validation preview, partial failure reporting, idempotent re-run.

## 6. E2E critical journeys (Playwright)

| # | Journey | Viewports |
|---|---------|-----------|
| J1 | Visitor searches "bagca nerimanov", filters by age & price, opens listing, submits enquiry as guest | mobile, desktop |
| J2 | Parent signs up via phone OTP (test OTP provider), books a visit | mobile |
| J3 | Owner signs up, enrols MFA, creates org & branch, completes listing, submits for review | desktop |
| J4 | Platform admin approves verification and publishes listing (aal2) | desktop |
| J5 | Admin invites teacher & accountant; they accept and land in correct context | desktop |
| J6 | Admissions moves enquiry → visit → enrolled; child & guardian created | desktop |
| J7 | Staff invites guardian; guardian accepts on phone and sees child | mobile |
| J8 | Teacher takes roll call for a classroom on tablet in < 10 interactions | tablet |
| J9 | Teacher composes & publishes daily reports for a classroom; parent sees timeline | tablet + mobile |
| J10 | Accountant runs monthly invoices, issues them; parent sees balance | desktop + mobile |
| J11 | Parent reports a bank transfer with screenshot → shows "Awaiting confirmation" (assert no "paid" wording) → accountant confirms → parent sees confirmed + PDF | mobile + desktop |
| J12 | Partial payment + overpayment credit applied to next invoice | desktop |
| J13 | Void payment requires MFA step-up and reason | desktop |
| J14 | Announcement with acknowledgement to one classroom; only that classroom's guardians see it | desktop + mobile |
| J15 | User who is teacher in Org A and guardian in Org B switches contexts without data bleed | desktop |
| J16 | Locale switch az → ru → en persists; formatting of money/dates correct | desktop |
| J17 | Suspended organisation: listing disappears, staff read-only, parents keep access to history | desktop |

## 7. Non-functional acceptance

| Area | Target | Tool |
|------|--------|------|
| Marketplace LCP | < 2.5 s p75 on Moto G-class emulation / 4G | Lighthouse CI |
| JS budget | marketplace route < 170 kB gz initial | Next build analyser in CI |
| Search RPC | p95 < 300 ms at 2 000 listings | k6 |
| Roll call save | p95 < 400 ms for 25 children | k6 |
| RLS overhead | < 2× vs service-role query on benchmark set | pgbench / EXPLAIN ANALYZE |
| Accessibility | 0 axe serious/critical violations on key pages | axe |

## 8. Quality gates

| Gate | Blocks |
|------|--------|
| Typecheck, lint, unit, pgTAP, integration, E2E smoke | Merge to `main` |
| RLS spec covers all tables; no table without RLS; definer function lint | Merge |
| Missing az translation keys | Merge |
| Full E2E, a11y, Lighthouse budgets, k6 | Release to production |
| Security checklist items for the phase closed | Phase exit |

## 9. Running the existing schema validation locally

**Current:** `scripts/db/test.sh` applies `supabase/migrations` and runs `supabase/tests` (SQL),
`scripts/db/seed-api-test.sh` prepares the API tests, then `npm test` and `npm run test:integration`.
See [10 — Backend implementation §6](10-backend.md#6-tests-and-results). The commands below validate the
original draft only.

```bash
psql -d <db> -v ON_ERROR_STOP=1 -f docs/sql/test-harness.sql
```
```bash
psql -d <db> -v ON_ERROR_STOP=1 -f docs/sql/schema.sql
```
```bash
psql -d <db> -f docs/sql/rls-smoke-test.sql
```
(Use an empty scratch database; the harness creates stand-ins for Supabase's `auth` schema and roles.
The smoke test runs inside a transaction and rolls back.)
