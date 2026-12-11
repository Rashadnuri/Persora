# 08 — Roadmap, MVP Scope & Risks

## 1. Strategy

**Launch the KMS with a handful of pilot kindergartens first, marketplace second — but build the
marketplace foundation early.** Reasons:
- Verified reviews and live availability (the marketplace's differentiators) only exist once kindergartens
  run on the KMS.
- A marketplace with few listings at launch is weak; a KMS pilot gives us real, consented listings.
- Finance records + daily reports are what create daily habit for parents and retention for kindergartens.

Estimates assume a team of **2 senior full-stack engineers, 1 design engineer, 0.5 product designer,
0.5 QA**, two-week sprints. They are planning estimates, not commitments; re-estimate after Phase 0.

## 2. Phases

```mermaid
gantt
  dateFormat  YYYY-MM-DD
  title Presora delivery plan (indicative)
  section Foundations
  Phase 0 Foundations           :p0, 2027-01-04, 4w
  section MVP
  Phase 1 Tenancy, onboarding, listing  :p1, after p0, 4w
  Phase 2 Daily operations + portal      :p2, after p1, 6w
  Phase 3 Finance ledger                 :p3, after p2, 5w
  Phase 4 Hardening & pilot              :p4, after p3, 3w
  section Post-MVP
  Phase 5 Public marketplace launch, reviews, messaging :p5, after p4, 6w
  Phase 6 Learning & analytics           :p6, after p5, 6w
```

### Phase 0 — Foundations (≈ 4 weeks)
- Repo bootstrap: Next.js (App Router, TS strict, `noUncheckedIndexedAccess`), pnpm, ESLint (+ boundaries), Prettier, Vitest, Playwright, Husky/lint-staged.
- Supabase: local stack, migrations split from `docs/sql/schema.sql` (tenancy + identity first), generated types, pgTAP harness in CI.
- `lib/supabase/*`, `createAction`, error mapping, logger, Sentry, request IDs.
- Auth: phone OTP via Send-SMS hook adapter (provider TBD), e-mail, MFA enrolment, middleware.
- i18n scaffolding (`next-intl`, az/ru/en, CI missing-key check).
- Design tokens for 3 surfaces, shadcn primitives themed, L2 patterns: PageHeader, DataTable, EmptyState, ErrorState, Skeletons, StatusBadge, Money.
- RLS performance benchmark on synthetic data (decides per-row vs set-based policy form).
- **Exit criteria:** sign in with phone & e-mail; create org; RLS test suite runs in CI; design tokens reviewed.

### Phase 1 — Tenancy, onboarding & listing (≈ 4 weeks) — *MVP*
- Organisation wizard, branches, staff invitations, role assignment, org/branch switchers.
- Listing editor (profile, media upload, programmes, prices, availability override, preview), submit for review.
- Platform admin: verification queue, listing approval, org suspend, audit view.
- Marketplace (soft, `noindex` until Phase 5): search with filters + az folding, listing page, enquiry & visit request, parent sign-up.
- Enrollment pipeline board (enquiries, visits).
- **Exit:** a pilot kindergarten can onboard, publish (internally), and receive enquiries.

### Phase 2 — Daily operations + parent portal (≈ 6 weeks) — *MVP*
- Age groups, classrooms, staff assignment; children & guardians; CSV import; enrolment with capacity checks.
- Guardian invitations & permission editor; media consent.
- Attendance roll call (tablet-first), check-in/out with pickup person.
- Daily reports batch composer, photos, publish; menus.
- Announcements (+ acknowledgement).
- Notifications: in-app inbox (Realtime), outbox dispatcher, e-mail + SMS for critical categories, preferences.
- Parent portal: Today feed, child pages (attendance, reports, menu, guardians), announcements, enquiries.
- **Exit:** a pilot classroom runs a full week digitally; parents receive reports.

### Phase 3 — Finance ledger (≈ 5 weeks) — *MVP*
- Payment methods, fee plans, discounts, late-payment policy config.
- Invoices: drafts, single issue, bulk monthly run (idempotent), void; PDF.
- Payments: record, confirm/reject queue, allocations, partial payments, credits, payment confirmation PDF.
- Parent: balances, invoices, "report a payment" with evidence upload.
- Finance overview & receivables ageing; CSV/XLSX export.
- Reminder notifications (due soon / overdue), late fee applied by staff action.
- **Exit:** pilot accountant closes one month end-to-end; reconciliation report matches their manual records.

### Phase 4 — Hardening & pilot (≈ 3 weeks) — *MVP*
- Security checklist P0 items closed; external review of RLS and auth flows.
- Accessibility audit (axe + manual), performance budgets, load test on search and roll call.
- Backup restore drill, runbooks, support process, onboarding playbook & training material (az/ru).
- Pilot with 3–5 kindergartens (consented, real data) — weekly feedback loop.

### Phase 5 — Public marketplace & engagement (≈ 6 weeks) — *v1.1*
- Public indexing, SEO landing pages, sitemap, structured data; map view; favourites & compare.
- Verified reviews + moderation + org replies; content reports.
- Secure messaging (guardian ↔ staff) with Realtime; absence reporting.
- Subscription plans & entitlement enforcement; B2B landing page.
- Web push (PWA), daily digest.

### Phase 6 — Learning & analytics (≈ 6 weeks) — *v1.2*
- Lesson planning, weekly timetable templates, shared lessons in portal.
- Development domains, observations, shared feedback, child development timeline.
- Full analytics: occupancy trends, attendance patterns, funnel conversion, collections; platform analytics.
- Org audit log viewer; dual control in finance; automated late fees.

### Later (P2 backlog)
Custom roles · staff HR/rota/staff attendance · offline-first teacher app · WhatsApp Business notifications ·
verified payment integrations (bank feeds / acquirers as a confirmation source) · native apps (if PWA
limits bite) · public API & integrations · cross-tenant child profile transfer (parent-controlled) ·
break-glass admin access · multi-currency · AI-assisted report drafting (only with explicit opt-in and review).

## 3. MVP vs later — summary

| Area | MVP (Phases 1–4) | Later |
|------|------------------|-------|
| Marketplace | Search, filters, listing pages, enquiry, visit request, admin approval (soft launch) | Public SEO launch, map, compare, favourites, reviews |
| Parent portal | Multi-child, guardians & permissions, attendance, daily reports, menu, finance, announcements, notifications | Messaging, development, lessons, absence reporting, push |
| KMS | Org/branches, staff & roles, classrooms, children, CSV import, enrolment pipeline, attendance, daily reports, menus, announcements, finance ledger, basic analytics, exports | Lessons, development, messaging, full analytics, audit viewer, HR |
| Admin | Verification, approvals, suspension, user lock, audit, manual subscriptions | Moderation queues, tickets UI, platform analytics, entitlements |

## 4. Technical risk register

| # | Risk | L | I | Mitigation |
|---|------|:-:|:-:|------------|
| R1 | **SMS OTP delivery in Azerbaijan** — Supabase's built-in SMS providers may not offer reliable/affordable +994 delivery | H | H | Send-SMS Auth Hook → adapter for a local or regional gateway; evaluate 2 providers in Phase 0; e-mail fallback; CAPTCHA + per-phone/IP limits against SMS pumping |
| R2 | **RLS performance/complexity** as policies grow | M | H | Helper functions, composite indexes, Phase 0 benchmark, `EXPLAIN` review in PRs touching policies, pgTAP matrix |
| R3 | **Child data privacy & legal exposure** | M | H | Legal review gate before pilot; data minimisation; consent records; separated health data; signed URLs |
| R4 | **Data residency** — no Supabase region in Azerbaijan | M | H | Open decision; single-region design keeps migration feasible (self-hosted Supabase or local cloud) if required |
| R5 | **Financial correctness** — rounding, concurrency, user misunderstanding of "paid" | M | H | Minor units, DB invariants, row locks, explicit status vocabulary, reconciliation in pilot |
| R6 | **Teacher adoption** — busy staff, shared tablets, patchy Wi-Fi | H | H | Tablet-first roll call (< 60 s per class), batch reports, defaults, offline queue P1, on-site training |
| R7 | **Onboarding friction** — data in spreadsheets/paper | H | M | CSV import with validation preview; concierge onboarding for pilots |
| R8 | **Multi-role context confusion** (parent who is also teacher; staff at two orgs) | M | M | Explicit context switcher; context shown in header; separate surfaces |
| R9 | **Identity duplication** (guardian invited by phone, signs up by e-mail) | M | M | Phone-first for guardians; invitations matched to verified phone; account linking flow P1 |
| R10 | **Review fraud/defamation** | M | M | Verified-enrolment gating, moderation, org reply, report flow, clear content policy (legal review) |
| R11 | **Azerbaijani search quality** | M | M | `az_fold` + trigram; synonym table (e.g. *bağça/uşaq bağçası/kindergarten/детский сад*); analytics on zero-result queries |
| R12 | **Supabase plan limits** (Realtime connections, storage transforms, Edge Function limits) | L | M | Pro plan for production; Realtime only for messaging/inbox; image transforms via `next/image` |
| R13 | **Server Actions misuse** (treated as private functions) | M | H | `createAction` wrapper mandatory; lint rule; security review checklist |
| R14 | **Scope creep across 4 surfaces** | H | M | Phase exit criteria; P0/P1/P2 discipline; one surface feature per sprint goal |
| R15 | **Localisation debt** | M | M | Keys from day one; CI missing-key check; ru pseudo-locale visual tests |

## 5. Definition of Done (every feature)
Zod schema shared client/server · RLS policies + pgTAP tests for new tables · action via `createAction` ·
loading/empty/error states · az strings complete (ru/en keys present) · accessibility check · audit coverage
for sensitive writes · E2E test for the happy path if user-facing critical · docs updated.

## 6. Open decisions (require business/legal owners — not assumed by engineering)

| # | Decision | Owner | Needed by |
|---|----------|-------|-----------|
| D1 | Applicable personal-data obligations for children's data, consent wording, retention periods | Legal counsel (Azerbaijan) | Before Phase 4 pilot |
| D2 | Whether hosting outside Azerbaijan (EU region) is acceptable | Legal counsel | Phase 0 (affects provider choice) |
| D3 | Whether "payment confirmation" documents have any fiscal/tax implications; wording | Legal / accountant | Phase 3 |
| D4 | Verification checklist for kindergartens (which documents, if any, are requested) — platform must not claim to verify licences unless a defined process exists | Business + legal | Phase 1 |
| D5 | Review policy & dispute process | Business + legal | Phase 5 |
| D6 | SMS provider selection & budget | Business + engineering | Phase 0 |
| D7 | SaaS pricing & plans | Business | Phase 5 |
| D8 | Final brand name & domain (decided: Presora) | Business | Done — Presora |
| D9 | Terms of service, privacy policy, cookie policy texts | Legal | Phase 4 |

## 7. Immediate next steps (Phase 0, week 1)
1. Create Git repository & attach to the workspace; commit this `docs/` package as the baseline.
2. Create Supabase projects (dev/staging/prod) in the agreed region; enable PITR on prod.
3. Bootstrap the Next.js app per 02 §2.1; split `schema.sql` into migrations (identity → tenancy first).
4. Port `rls-smoke-test.sql` into pgTAP and wire CI.
5. Start SMS provider evaluation (R1) and legal questions D1/D2 in parallel.
