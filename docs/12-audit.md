# 12 — Production-Readiness Audit (2026-12-11)

Scope: functional QA, application security, finance correctness, performance, accessibility,
responsiveness, code quality and design QA of the integrated application (docs 10–11).
Everything below was executed against the real application: the PostgreSQL 16 database with all
migrations and RLS, the production Next.js build (`next build` + `next start`) and a headless
Chromium. Nothing here was verified against a hosted Supabase project (see §8).

**Verdict: not production-ready.** All critical and high-severity defects that were found in code
were fixed and covered by regression tests, but one high-severity product gap remains (confirmed
payments cannot be reversed from the UI because MFA is not implemented), and Supabase Auth,
Storage and Realtime have never been exercised against a real project.

## 1. Critical (all fixed)

Each was reproduced as a real database operation that succeeded, then fixed, then turned into a
failing-before/passing-after check in `supabase/tests/90_security_audit.test.sql`.

| # | Defect | Fix |
|---|---|---|
| C1 | A room-1 teacher could publish a daily report for a room-2 child; the child's parents were notified | `guard_classroom_row` trigger: classroom must match org/branch and the child must be enrolled in it on that date (`BH_CHILD_NOT_IN_CLASSROOM`) |
| C2 | Org A could attach programs/photos to org B's public listing | `guard_same_org` trigger on `listing_programs`, `listing_media` |
| C3 | Org A could attach a confirmed visit to org B's inquiry, visible to B's parent | `guard_same_org` on `visit_requests.inquiry_id` |
| C4 | Org A could record a payment for org B's child (and B's parent could read it) | `record_payment` checks child ∈ org; `guard_same_org` on `payments.child_id` |
| C5 | Payment allocations could target another child's invoice in the same org | allocations must be invoices of the payment's child |
| C6 | Staff could be invited scoped to another org's branch; announcements could reference another org's branch/classroom | `guard_same_org` on `invitations`, `announcements`; `guard_announcement_scope` |
| C7 | `messages.organization_id` was client-controlled | `stamp_message_org` trigger takes it from the conversation |

In total `guard_same_org` now protects 33 reference columns across 22 tables
(migration `20261211270000_tenant_reference_integrity.sql`). A plain FK only proves the row exists;
these triggers prove it belongs to the same tenant.

## 2. High

| # | Finding | Status |
|---|---|---|
| H1 | Payment could be booked under another branch (branch-scoped accountant bypass) | **Fixed**: `p_branch` must equal the child's branch |
| H2 | Account credit could be moved to another family's child | **Fixed**: only same child or a child of the same payer guardian (`BH_CREDIT_OTHER_FAMILY`) |
| H3 | Double submission created two payments (RCP-000001, RCP-000002) | **Fixed**: `payments.request_key` + partial unique index; forms send a per-render UUID (`<RequestKey />`); repeat returns the first payment |
| H4 | Stacked discounts produced a −480 line on a 400 invoice | **Fixed**: cumulative cap in `generate_monthly_invoices`; zero sibling lines are not inserted |
| H5 | Future-dated and zero-amount payments accepted | **Fixed** |
| H6 | No security headers (clickjacking possible) | **Fixed** in `next.config.ts`: `X-Frame-Options: DENY`, CSP `frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`, nosniff, Referrer-Policy, Permissions-Policy, COOP, HSTS (production) |
| H7 | RLS helpers re-planned on every call (`has_child_perm` 3.7 ms/call; parent pages 300–600 ms of SQL) | **Fixed**: helpers converted to plpgsql (plan caching), see §6 |
| **H8** | **`void_payment` requires an `aal2` (MFA) session, but the app has no MFA enrolment/challenge UI, so a confirmed payment can never be reversed from the UI** | **OPEN — blocker.** The check is correct and was kept. Requires Supabase MFA (TOTP) enrolment + step-up, then verification |

## 3. Medium (open, documented)

- No file-upload UI anywhere (child documents, listing photos, verification documents): API only.
- Media gallery: DB layer only; public gallery, lightbox, video modal, Media Manager and publish worker are not built.
- No e-mail sender: invitation links must be copied and sent manually; no reminders.
- No scheduler: monthly invoices, late fees and reminders run only when staff press the button.
- No realtime: notifications poll every 30 s.
- CSP does not yet restrict scripts (needs a nonce-based `script-src` via `proxy.ts`).
- Billing policy: no proration for mid-month start/end; ended enrolments are not billed for the partial month; paused enrolments are billed in full; zero-total invoices are issued and display as paid; when several `auto_apply` discounts exist only one is chosen. These are business decisions to confirm, not code defects.
- Teacher public-profile consent is recorded by staff, not by the teacher.
- No PDF receipts; no menu management UI.

## 4. Minor UI/UX (fixed unless stated)

- Contrast below 4.5:1 in 8 places (optional markers, pagination ellipsis, error reference, notification dates, sidebar text, tab triggers, search clear icon) → raised to `charcoal-500/600`, `navy-300`.
- Duplicate form ids in repeated forms (team, branches) → `FormField scope`.
- FAQ tabs had invalid `aria-controls`; filter toggle had no label; heading levels skipped; empty table headers; scrollable tables not keyboard-reachable; identical landmark names → all fixed (`Table` is a labelled, focusable region named after its columns).
- Wide tables widened the whole page on phones (an `sr-only` header escaped the scroller) → scroller is now `relative`; 0 overflow at 390/820/1440 px.
- Currency sign wrapped onto its own line in narrow columns → no-break space in `formatMoney`.
- Touch targets: 56 → 5 below 24×24 px; the remaining 5 are in-sentence links and skip links (WCAG 2.5.8 exceptions).
- Open: language menu offers RU/EN as disabled "tezliklə" items.

## 5. Security findings — verified secure (no change needed)

HTTP/session (`http-probe`, production build): `alg=none` token → 401; edited-`sub` token → 401;
no cookie → 401 / redirect; test-auth endpoint inert without its secret; cross-origin POST with
cookie → 403; `next=` open redirect not followed; private pages `Cache-Control: no-store`;
API IDOR across orgs → empty/404; parent → org workspace, teacher → admin console, owner A → org B → 404.

Database (executed as each fixture role): unverified user cannot create an org; parent cannot
elevate capabilities, claim another guardian, insert payments or mark others' notifications;
guardian without finance capability sees no finance; anonymous sees nothing private; admin RPCs
refuse non-admins; storage object paths and `../` traversal are denied; private media has no public URL.

## 6. Performance findings

| Measure (local, production build) | Before | After |
|---|---|---|
| 200 × `has_child_perm` | 739 ms | 3–5 ms |
| guardians count under RLS | 84 ms | ~2.5 ms |
| SQL time, parent overview / child finance | 300–600 ms | 11 / 24 ms |
| Parent overview queries | N+1 per child | 3 batched queries |
| Queries per page (14 key pages) | — | 10–30, no N+1 |

Mobile page metrics (56 page-views, no throttling): TTFB ≤ 187 ms, LCP ≤ 428 ms, CLS 0,
JS 197–255 KB transferred per page. No raster images are served yet (no uploads), so image
optimisation is untested. Lists are paginated server-side. Field Core Web Vitals require a real deployment.

## 7. Test coverage (all executed on 2026-12-11)

| Gate | Result |
|---|---|
| `tsc --noEmit` | clean |
| `eslint` | clean |
| SQL suites 00–95 (PostgreSQL 16, 29 migrations) | **470 checks, 11 suites, 0 failed** (+57 from this audit: suites 90, 95) |
| Vitest unit | 43 passed |
| Vitest integration (API routes against the DB) | 57 passed (+2: idempotent payment, future/zero payment) |
| E2E desktop / mobile (production build) | 15 / 15 steps passed each |
| axe-core WCAG 2.2 AA + best practice, 168 page-views (anon, parent, owner, teacher, admin × 390/820/1440) | **0 violations** (initially 9 rules) |
| Internal link check (96 links) | 0 broken |
| Horizontal overflow | 0 |
| Console errors | only the intentional 404 page |
| `next build` | succeeds |

Not covered: real Supabase Auth/Storage/Realtime, e-mail, payments by other methods than
manual records, load testing, real-device testing, screen-reader manual testing.

## 8. Production-readiness assessment

Ready in code: tenant isolation, role enforcement in the database, finance arithmetic (integer
minor units, half-up), idempotency, audit log, accessibility baseline, performance baseline.

Blocking before launch:
1. MFA (TOTP) enrolment and step-up, so payment reversal (H8) works.
2. Run the migrations and the full test suite against a real Supabase project; verify Auth
   cookies, Storage signed URLs and RLS on `storage.objects` there.
3. Upload UI for documents and listing photos (or remove the features from scope).
4. E-mail delivery for invitations and password reset.
5. Nonce-based script CSP; scheduled invoice generation; business sign-off on billing policy (§3).
