# Presora — Architecture & Planning Package

> Status: **Design baseline v0.1** · Date: 2026-12-09 · Owner: Principal Engineering
> Product name: **Presora** — "Early Education. Better Managed." (formerly the working title "BagchaHub").

This package is the planning baseline required before any feature implementation begins.
No application code has been written yet, on purpose (see §2).

## 1. Document index

| # | Document | Purpose |
|---|----------|---------|
| 01 | [Product Requirements Document](01-PRD.md) | Personas, scope, functional & non-functional requirements, payments rule |
| 02 | [Technical Architecture](02-technical-architecture.md) | App architecture, API design, auth flows, storage, notifications, error handling, i18n, observability |
| 03 | [Database Design & ERD](03-database.md) | ERD, table catalogue, relationships, indexes, RLS model, finance integrity |
| 03a | [`../supabase/migrations`](../supabase/migrations) | **Source of truth** for the schema: 29 ordered migrations (the original draft `sql/schema.sql` is kept for history only) |
| 04 | [Roles & Permission Matrix](04-roles-permissions.md) | Role catalogue, permission keys, scoping rules, matrix |
| 05 | [Route Map](05-route-map.md) | All routes per surface, guards, rendering strategy |
| 06 | [Design System & Component Architecture](06-design-system-components.md) | Three surfaces, tokens, typography, components, states, accessibility |
| 07 | [Security Checklist](07-security-checklist.md) | Release-gating security controls |
| 08 | [Roadmap, MVP Scope & Risks](08-roadmap.md) | Phased plan, MVP vs later, risk register, open decisions |
| 09 | [Testing Plan](09-testing-plan.md) | Test pyramid, RLS test matrix, E2E journeys, quality gates |
| 10 | [Backend Implementation](10-backend.md) | As-built backend: migrations, RLS summary, API reference, security controls, test results, open issues |
| 11 | [Integrated Application](11-integration.md) | Surfaces and guards, workflows, consistency rules, E2E results, what is not done |
| 12 | [Production-Readiness Audit](12-audit.md) | QA, security, finance, performance and accessibility audit: findings, fixes, test results, readiness verdict |

## 2. Repository inspection (step 1–3 of the brief)

| Check | Finding |
|-------|---------|
| Working directory | `/home/user` was **empty** — no source files, no `package.json`, no config |
| Version control | Not a git repository; no remote attached to this session |
| Existing dependencies | None |
| Existing Supabase project / migrations | None found |
| Tooling available in the build container | Node 22.x, npm 10.x, pnpm 10.x, Docker, PostgreSQL 16 client/server |
| Supabase CLI | Not installed (will be added as a dev dependency, pinned) |

**Conclusion:** this is a greenfield project. There is no existing work to preserve or migrate.
If a repository with prior work exists elsewhere, it must be attached and this inspection repeated
before Phase 0 starts — the plan assumes nothing pre-exists.

## 3. Ten decisions that shape everything else

1. **Single Next.js App Router application, four surfaces** (marketplace, parent portal, kindergarten
   dashboard, platform admin) separated by route groups and per-surface layouts/themes — not four apps.
   One deploy, one auth session, shared domain modules. Admin may later move to its own host.
2. **Shared-schema multi-tenancy** with `organization_id` on *every* tenant-owned row (denormalised even
   where derivable) so every RLS policy is a cheap, indexable predicate.
3. **Authorization lives in Postgres.** RLS policies call a small set of `SECURITY DEFINER` helper
   functions (`has_org_permission`, `can_access_child`, `guardian_can`) driven by a seeded
   `role_permissions` table. The app layer re-checks for UX and defence-in-depth, never as the only gate.
4. **Roles are scoped**: a role assignment is `(member, role, branch_id | NULL)`; `NULL` = whole
   organization. Teachers are further narrowed to their assigned classrooms.
5. **Child records are tenant-owned.** A child enrolled in two kindergartens exists as two records;
   the parent portal aggregates by the guardian's `user_id`. No cross-tenant child sharing in MVP.
6. **Guardians exist before accounts.** `guardians` are org-scoped contacts that may later be linked to a
   user via a verified phone/e-mail invitation. Pickup-only contacts never need an account.
7. **No payment gateway.** Finance is a ledger of invoices, externally-made payments and allocations.
   Only a `confirmed` payment, confirmed by authorised staff, ever reduces a balance. Parents may *report*
   a payment; that is a claim, not a receipt. Amounts are integer minor units (qəpik).
8. **Writes through Server Actions / Postgres RPC, reads through RSC.** Multi-row invariants
   (payment allocation, invoice numbering, enrollment, invitation acceptance) are single Postgres
   functions so they are atomic and RLS-consistent.
9. **Transactional outbox for notifications.** Domain writes insert outbox rows in the same transaction;
   a dispatcher delivers in-app / e-mail / SMS with retries and idempotency.
10. **Azerbaijani-first, i18n-ready** via `next-intl` (az default, ru, en). UI strings in message catalogues;
    tenant-authored content in `jsonb` locale maps; search uses an Azerbaijani-aware folding function.

## 4. Ground rules carried through all documents

- No invented legal requirements, licences or certifications. Where a legal question exists it is listed
  as an **open decision requiring counsel** (see 08 §6), not answered.
- No fabricated kindergartens, teachers, reviews or statistics. Seed data lives in `supabase/seed/demo.sql`,
  every demo organisation has `is_demo = true`, names are prefixed `DEMO —`, and demo rows are excluded from
  production search and analytics.
- "Educational approach" tags (e.g. Montessori-inspired) are **self-declared by the kindergarten** and
  labelled as such in UI; the platform's "Verified" badge means only that *the platform verified the
  organisation's identity/contact details*, using a checklist defined by the business (open decision).
