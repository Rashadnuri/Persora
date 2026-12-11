# 11 — Integrated application (as built, 2026-12-11)

This document describes how the marketplace, parent portal, kindergarten workspace and platform
console fit together. It also gives the verification results and lists what is **not** done.
The backend layer is described in [10-backend.md](10-backend.md).

## 1. Surfaces and guards

| Surface | Routes | Who | Guard (server side) |
|---|---|---|---|
| Marketplace | `/`, `/bagcalar`, `/bagcalar/[slug]`, `/elaqe`, `/suallar`, `/platforma`, `/qosul` | everyone | `publicDb()` runs as `anon`; RLS shows only listings of **active and approved** organizations |
| Auth | `/giris`, `/qeydiyyat`, `/sifre`, `/sifre/yeni`, `/devet`, `/auth/confirm` | everyone | Supabase Auth through `/api/auth/*` (same-origin, rate-limited) |
| Parent portal | `/valideyn/**` | guardians | `requireViewer`; each child page re-checks `guardian_can(child, capability)` in the database |
| Kindergarten workspace | `/app/[org]/**` | org members | `orgAccess(org)` (membership) and `requireOrgCap(org, perm)` **in every page**, not only the layout. Navigation is built from the same permission set |
| Platform console | `/admin/**` | platform admins | `requirePlatformAdmin()` in every page; mutations go through `SECURITY DEFINER` RPCs that re-check the platform role |

The client never sends a role. Every Server Action resolves the viewer from the session cookie
and runs inside `withRls`, which sets `request.jwt.claims` and `role authenticated`. All authorization
decisions are made by Postgres policies and RPCs. A teacher who types `/app/<org>/maliyye`
gets "not found". A parent who types another family's child id gets "not found".

## 2. Migrations added for integration

| # | File | Contents |
|---|---|---|
| 2300 | `integration_workflows` | Public visibility only for active and approved orgs (suspension hides them at once). Inquiries, applications and visit requests. Verified reviews and moderation. `approve_application` creates the child, guardian, link and enrollment in **one transaction** with a capacity check. Messaging, announcements, daily-report publishing, check-in/out. Notification triggers that respect guardian capabilities and user preferences. Payment-due reminders. Verification queue, admin RPCs, analytics, audit-log access |
| 2400 | `reference_data` | Azerbaijani geography and service vocabularies (no organizations, people or reviews) |
| 2500 | `contact_and_menus` | Contact form stored as a support ticket; guardians read their branch's menus |
| 2600 | `admin_console_reads` | Super admins can list platform role holders |

## 3. Workflows

**Parent:**
- registration and e-mail verification;
- marketplace search with filters, sort and pagination;
- inquiry, visit request and enrollment application;
- the application's status;
- child dashboard, attendance history, daily reports, development records and lessons;
- invoices, payments and balance (only with the `finance` capability);
- notifications with per-type in-app and e-mail preferences;
- announcements;
- messaging with the kindergarten;
- accepting a guardian invitation.

**Kindergarten:**
- org registration (`/qosul`), branches, listing profile, programs and schedule;
- submission for verification;
- staff invitations, role assignment and revocation, teacher public profiles (consent-based);
- children, guardians, capabilities and guardian invitations;
- classrooms (capacity can never drop below the enrolled count), staff assignment and enrollment;
- attendance with check-in and check-out, daily reports (draft, then publish), lesson plans and observations;
- invoices (draft, issue, void with reason), monthly generation, payments (record, confirm, reject, void), fee plans, payment methods, balances and reminders;
- admissions;
- announcements, messages and review responses.

**Platform admin:**
- dashboard from `admin_platform_stats()` (live counts, no hardcoded numbers);
- verification queue with approve or reject and a reason;
- organizations (suspend, reactivate, archive);
- listing and review moderation;
- tickets and content reports;
- users and platform roles;
- subscriptions (records only: the platform charges nothing);
- audit log.

## 4. Data-consistency guarantees (where enforced)

| Rule | Enforcement |
|---|---|
| Attendance appears in parent history | Parents read the same `attendance` rows under RLS (`guardian_can(..., 'attendance')`) |
| A published report reaches the right parents | Publish trigger notifies only guardians linked to that child who have the `daily_reports` capability |
| Confirmed payments update balances | `v_child_balances` is computed from issued invoices and **confirmed** allocations only. A recorded but unconfirmed payment does not count |
| Enrollment updates capacity | `enroll_child` and `approve_application` lock the classroom and count active enrollments in the same transaction |
| Teacher assignment updates permissions | `has_classroom_perm` reads `classroom_staff` live, so removing a teacher revokes access on the next request |
| Suspension disables access | Public views filter by `org_is_public()`. The workspace shows a suspension banner, and operational write policies require an active org |
| Money | Integer minor units end to end (`parseMinor`, `bigint`). No floats. Corrections are made by void or reversal, never by update |

## 5. Verification (2026-12-11)

| Check | Result |
|---|---|
| `eslint .` | 0 errors, 0 warnings |
| `tsc --noEmit` | clean |
| `next build` | success |
| SQL suites `00`–`80` (PostgreSQL 16) | **413 checks passed**, 0 failed (at integration time; after the audit: 470 checks in 11 suites, see [12-audit.md](12-audit.md)) |
| Vitest unit | **43 passed** |
| Vitest API integration | **55 passed** |
| E2E scenarios A–F (`npm run test:e2e`), desktop 1440px, dev server | **15/15 steps passed** |
| E2E scenarios A–F (`npm run test:e2e:mobile`), Pixel 7 emulation | **15/15 steps passed** |
| E2E scenarios A–F against the production build (`next start`) | **15/15 steps passed** |
| Mobile horizontal-overflow scan, 45 pages at 412px | no overflow |

Every E2E step checks both directions: the allowed action works, and a user without permission
gets "not found" or no data. Examples:
- a teacher from another room cannot record attendance;
- a grandmother without the finance capability cannot see the balance;
- a parent from another org cannot see the child;
- a non-admin cannot open the console.

Running the E2E suite:

```
sudo -u postgres scripts/db/test.sh nonexistent && sudo -u postgres scripts/db/seed-api-test.sh
npm run dev   # or: npm run build && npm start, with the env below
npm run test:e2e
```

The suite needs `E2E_AUTH_SECRET` and a **localhost** `SUPABASE_URL`. `/api/test-auth` is a
**test double** that mints a Supabase-format session cookie for a fixture user. It returns 404
unless all three conditions hold: the secret matches, `SUPABASE_URL` is localhost, and `SUPABASE_JWT_SECRET` is set.
It is not a sign-in method.

## 6. Not done or not verified

* **No real Supabase project was used.** Sign-up, e-mail confirmation, password recovery, Storage
  uploads and Realtime were not exercised against GoTrue/Storage. The Supabase stack could not
  be reached from the build environment.
* **No realtime transport.** Notifications are rows written by database triggers. The header bell
  polls every 30 s. Supabase Realtime is not wired.
* **No e-mail delivery.** E-mail notifications go into an outbox table. No sender worker exists.
* **Invitation links are shown to the inviting staff member,** who must send them manually.
* **Verification documents:** the submission form is a checklist. A document upload UI is not built
  (the storage bucket and policies exist).
* **Menus:** guardians can read them, but there is no management UI for staff.
* **Media gallery:** only the database layer exists. Not built:
  - the public gallery, lightbox and video modal;
  - the Media Manager;
  - the publish worker.
* **PDF** receipts and invoices are not generated. Receipts are shown on screen.
* **Background schedules:** monthly invoice generation, late fees and due-date reminders are run from
  the UI (buttons). There is no cron.
* **Not-found inside streamed segments.** A page that calls `notFound()` after streaming starts
  returns HTTP 200 with the not-found content. This is Next.js behaviour with `loading.tsx`. The
  content is still not shown.
* Load testing and connection-pooler behaviour were not checked.
