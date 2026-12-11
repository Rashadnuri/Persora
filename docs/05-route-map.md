# 05 — Route Map

Conventions: all routes live under `src/app/[locale]/…`; `az` has no prefix, `ru`/`en` are prefixed.
Marketplace paths are localized via `next-intl` `pathnames` (az shown first). Guard legend:
**pub** public · **auth** signed-in · **g** guardian of the resource · **perm:x** org permission ·
**pa** platform admin (+aal2). Rendering: **ISR**, **SSR** (dynamic RSC), **CSR** (client island heavy).

## 1. Marketplace — `(marketplace)`

| Route (az / ru / en) | Purpose | Guard | Render |
|----------------------|---------|-------|--------|
| `/` · `/ru` · `/en` | Home: search hero, cities, how it works, for-kindergartens CTA | pub | ISR |
| `/bagcalar` · `/ru/detskie-sady` · `/en/kindergartens` | Search & results (filters in query string), list/map toggle | pub | SSR + streaming |
| `/bagcalar/[city]` | City landing page (SEO) | pub | ISR |
| `/bagcalar/[city]/[district]` | District landing page | pub | ISR |
| `/b/[slug]` | Listing profile: gallery, about, programmes, schedule, prices, availability, facilities, reviews preview, map, CTA | pub | ISR + tag revalidation |
| `/b/[slug]/reyler` (`/reviews`) | All reviews | pub | ISR |
| `/b/[slug]/muraciet` (`/enquire`) | Enquiry form (sheet on desktop, page on mobile) | pub (guest allowed) | SSR |
| `/b/[slug]/ziyaret` (`/visit`) | Visit request | pub (guest allowed) | SSR |
| `/muqayise` (`/compare`) | Compare up to 3 (P1) | pub | CSR |
| `/bagcalar-ucun` (`/for-kindergartens`) | B2B landing, plans, sign-up CTA | pub | ISR |
| `/haqqimizda`, `/elaqe`, `/huquqi/mexfilik`, `/huquqi/sertler` | About, contact, privacy, terms | pub | ISR |
| `/sitemap.xml`, `/robots.txt`, OG image routes | SEO | pub | generated |

## 2. Auth — `(auth)`

| Route | Purpose |
|-------|---------|
| `/giris` (`/sign-in`) | Phone OTP (default) or e-mail; `?returnTo=` (validated, same-origin only) |
| `/qeydiyyat` (`/sign-up`) | Parent sign-up; link to kindergarten sign-up |
| `/qeydiyyat/bagca` (`/sign-up/kindergarten`) | Org owner sign-up → MFA enrolment → create organisation wizard |
| `/tesdiq` (`/verify`) | OTP entry |
| `/mfa`, `/mfa/qurasdir` | MFA challenge / enrolment |
| `/sifre-berpa` | Password reset |
| `/devet/[token]` (`/invite/[token]`) | Invitation acceptance (staff or guardian) |
| `/auth/callback` | OAuth / magic-link code exchange (route handler) |

## 3. Parent portal — `(portal)/valideyn` (`/parent`)

| Route | Purpose | Guard |
|-------|---------|-------|
| `/valideyn` | Today feed: per child check-in status, latest report, announcements, balance due | auth |
| `/valideyn/usaqlar/[childId]` | Child overview (tabs below) | g |
| `…/[childId]/davamiyyet` (`/attendance`) | Calendar + list | g |
| `…/[childId]/hesabatlar` (`/reports`) · `/[date]` | Daily reports timeline / detail | g + reports |
| `…/[childId]/inkisaf` (`/development`) | Shared observations & feedback (P1) | g + reports |
| `…/[childId]/menyu` (`/menu`) | Weekly menu & routine | g |
| `…/[childId]/dersler` (`/lessons`) | Shared lesson plans (P1) | g + reports |
| `…/[childId]/qeyyumlar` (`/guardians`) | Guardians & pickup list; invite (if `can_manage_guardians`) | g |
| `/valideyn/maliyye` (`/finance`) | Balances per child/kindergarten, invoices, payments | auth (filtered by `can_view_finance`) |
| `/valideyn/maliyye/hesab/[invoiceId]` | Invoice detail, PDF, "report a payment" | g + finance |
| `/valideyn/maliyye/odenis/[paymentId]` | Payment record & confirmation PDF (if confirmed) | g + finance |
| `/valideyn/mesajlar` · `/[conversationId]` | Messaging (P1) | participant |
| `/valideyn/elanlar` | Announcements | auth |
| `/valideyn/muracietler` | My enquiries & visits | auth |
| `/valideyn/sevimliler` | Favourites | auth |
| `/valideyn/bildirisler` | Notification inbox | auth |
| `/valideyn/ayarlar` | Profile, language, notification preferences, consents, sessions, data export | auth |

## 4. Kindergarten dashboard — `(dashboard)/app`

Not localized in path segment names (internal app, `noindex`); UI language follows profile locale.
Branch context: `?b=<branchId>` (validated against assignments), persisted in a cookie; "All branches"
for org-wide roles.

| Route | Purpose | Guard |
|-------|---------|-------|
| `/app` | Org switcher / redirect to last org; create organisation | auth |
| `/app/[org]` | Overview: today's attendance, enquiries, receivables, alerts (role-adaptive) | member |
| `/app/[org]/today` | Teacher home: my classrooms, roll call, reports to finish | classroom staff |
| `/app/[org]/attendance` · `/[classroomId]/[date]` | Roll call grid (tablet-first), check-in/out | perm:attendance.read |
| `/app/[org]/daily-reports` · `/[classroomId]/[date]` | Batch editor, publish | perm:daily_report.read |
| `/app/[org]/children` · `/new` · `/import` | Child registry, CSV import | perm:child.read |
| `/app/[org]/children/[childId]` (tabs: profile, guardians, health, enrolment, attendance, reports, development, finance, documents) | Child record | perm:child.read (+ tab perms) |
| `/app/[org]/enrollment` | Pipeline board: enquiries → visits → offers → enrolled / waitlist | perm:enrollment.read |
| `/app/[org]/enrollment/inquiries/[id]`, `/visits` | Detail, scheduling | perm:enrollment.manage |
| `/app/[org]/classrooms` · `/[classroomId]` | Classrooms, capacity, staff assignment, roster | perm:classroom.manage (read for members) |
| `/app/[org]/lessons` · `/[classroomId]/week/[isoWeek]` | Lesson plans & timetable (P1) | perm:lesson.read |
| `/app/[org]/development` · `/frameworks` | Observations, domains (P1) | perm:development.read |
| `/app/[org]/menus` | Menus per branch/week | perm:menu.manage |
| `/app/[org]/finance` | Finance overview: invoiced, collected (confirmed), outstanding, ageing | perm:finance.read |
| `/app/[org]/finance/invoices` · `/new` · `/run` · `/[id]` | Invoices list, single, bulk run, detail | perm:finance.read |
| `/app/[org]/finance/payments` · `/pending` · `/[id]` | Payments, confirmation queue | perm:finance.read |
| `/app/[org]/finance/balances` | Per-guardian/child balances & credits | perm:finance.read |
| `/app/[org]/finance/settings` (fee plans, discounts, methods, late policy, numbering) | Configuration | perm:finance.settings.manage |
| `/app/[org]/announcements` · `/new` | Announcements | perm:announcement.manage |
| `/app/[org]/messages` · `/[conversationId]` | Inbox (P1) | perm:message.staff |
| `/app/[org]/listing` (tabs: profile, media, programmes, pricing, availability, preview) | Listing editor, submit for review | perm:listing.read |
| `/app/[org]/reviews` | Reviews & responses (P1) | perm:review.read |
| `/app/[org]/analytics` | Occupancy, attendance, funnel, finance | perm:analytics.read |
| `/app/[org]/staff` · `/invite` · `/[memberId]` | Staff & roles | perm:staff.read |
| `/app/[org]/settings` (organisation, branches, academic years, age groups, notifications, verification, subscription) | Settings | perm:org.settings.manage |
| `/app/[org]/audit` | Audit log viewer (P1) | perm:audit.read |
| `/app/[org]/exports` | Data exports | perm:data.export (aal2) |

## 5. Platform admin — `(admin)/admin`

All routes: platform admin + `aal2`; separate host `admin.<domain>` recommended at P1 with tighter CSP.

| Route | Purpose | Role |
|-------|---------|------|
| `/admin` | KPIs, queues summary | any |
| `/admin/verification` · `/[requestId]` | Verification queue & decision | super_admin, moderator |
| `/admin/organizations` · `/[orgId]` | Org detail: status, branches, listings, subscription, notes, suspend | any (actions by role) |
| `/admin/listings` | Review queue (pending_review), unpublish | super_admin, moderator |
| `/admin/reviews` · `/reports` | Moderation | super_admin, moderator |
| `/admin/users` · `/[userId]` | Lookup, lock, revoke sessions | super_admin, support |
| `/admin/subscriptions`, `/admin/plans` | Plans & subscription records | super_admin |
| `/admin/tickets` · `/[ticketId]` | Support & complaints | any |
| `/admin/notifications` | Outbox health, dead letters | super_admin |
| `/admin/taxonomy` | Cities, districts, services, approaches | super_admin |
| `/admin/analytics` | Platform analytics | super_admin |
| `/admin/audit` | Platform audit log | super_admin |

## 6. Route handlers — `app/api`

| Route | Purpose | Auth |
|-------|---------|------|
| `POST /api/cron/[job]` | invoice due reminders, overdue flags for notifications, retention jobs | `CRON_SECRET` header, constant-time compare |
| `POST /api/hooks/sms-status` | SMS delivery receipts | provider signature |
| `GET /api/exports/[kind]` | CSV/XLSX streams | session + perm + aal2 |
| `GET /api/documents/invoice/[id].pdf`, `/receipt/[id].pdf` | PDF rendering | session; RLS read |
| `POST /api/uploads/sign` | Signed upload URL for constrained buckets | session + perm |
| `GET /api/health` | Liveness + DB round-trip | public, no data |

## 7. Middleware responsibilities (and non-responsibilities)
Does: refresh Supabase session, resolve locale, redirect unauthenticated users away from `/valideyn`, `/app`, `/admin`,
set security headers & CSP nonce. Does **not**: authorize data access (RLS + actions do), query role tables
(edge latency, staleness).
