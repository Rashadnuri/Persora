# 03 — Database Design & ERD

> **As built:** the schema now lives in [`supabase/migrations`](../supabase/migrations) (70 tables, all with RLS
> enabled and forced, 138 policies) and is tested by `supabase/tests` (319 checks). See
> [10 — Backend implementation](10-backend.md). The draft below is kept as the design record.

The executable draft is [`sql/schema.sql`](sql/schema.sql) (61 tables, all with RLS enabled and forced,
109 policies). It applies cleanly to PostgreSQL 16 using [`sql/test-harness.sql`](sql/test-harness.sql)
(a minimal stand-in for Supabase's `auth` schema and roles), and [`sql/rls-smoke-test.sql`](sql/rls-smoke-test.sql)
passes 24/24 checks: tenant isolation, teacher classroom scoping, guardian finance permission,
invoice numbering and immutability, partial payments, over-allocation rejection, MFA-gated void,
audit capture, anonymous denial.

## 1. Domain map

```mermaid
flowchart LR
  ID[Identity<br/>profiles, platform_admins, consents]
  TN[Tenancy<br/>organizations, branches, members, member_roles, invitations]
  MK[Marketplace<br/>listings, media, programs, inquiries, visits, favorites]
  OP[Operations<br/>classrooms, children, guardians, enrollments]
  DY[Daily<br/>attendance, daily_reports, menus, lessons, development]
  FN[Finance<br/>fee_plans, discounts, invoices, payments, allocations]
  CM[Communication<br/>announcements, conversations, messages, notifications, outbox]
  PL[Platform<br/>reviews, reports, verification, plans, subscriptions, tickets, audit_log]
  ID --> TN --> OP --> DY
  OP --> FN
  TN --> MK --> OP
  OP --> CM
  MK --> PL
  TN --> PL
```

## 2. ERD — tenancy & identity

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : "1:1"
  PROFILES ||--o| PLATFORM_ADMINS : "may be"
  ORGANIZATIONS ||--|{ BRANCHES : owns
  ORGANIZATIONS ||--o{ ORGANIZATION_MEMBERS : has
  PROFILES ||--o{ ORGANIZATION_MEMBERS : "is member in"
  ORGANIZATION_MEMBERS ||--o{ MEMBER_ROLES : "assigned"
  BRANCHES ||--o{ MEMBER_ROLES : "scopes (NULL = org-wide)"
  ROLES ||--o{ MEMBER_ROLES : ""
  ROLES ||--o{ ROLE_PERMISSIONS : grants
  PERMISSIONS ||--o{ ROLE_PERMISSIONS : ""
  ORGANIZATIONS ||--o{ INVITATIONS : issues
  ORGANIZATIONS ||--o{ ORGANIZATION_SUBSCRIPTIONS : "billed via"
  PLANS ||--o{ ORGANIZATION_SUBSCRIPTIONS : ""
  ORGANIZATIONS ||--o{ VERIFICATION_REQUESTS : submits

  ORGANIZATIONS { uuid id PK  text slug UK  org_status status  verification_status verification_status  bool is_demo  text timezone }
  BRANCHES { uuid id PK  uuid organization_id FK  int city_id FK  int district_id FK  text timezone }
  ORGANIZATION_MEMBERS { uuid id PK  uuid organization_id FK  uuid user_id FK  member_status status }
  MEMBER_ROLES { uuid id PK  uuid member_id FK  org_role role  uuid branch_id FK "nullable" }
```

## 3. ERD — marketplace

```mermaid
erDiagram
  BRANCHES ||--o| LISTINGS : "public profile (1 per branch)"
  LISTINGS ||--o{ LISTING_MEDIA : has
  LISTINGS ||--o{ LISTING_PROGRAMS : offers
  LISTINGS ||--o{ INQUIRIES : receives
  INQUIRIES ||--o{ VISIT_REQUESTS : "may request"
  PROFILES ||--o{ INQUIRIES : "submits (optional, guests allowed)"
  PROFILES ||--o{ FAVORITES : saves
  LISTINGS ||--o{ FAVORITES : ""
  LISTINGS ||--o{ REVIEWS : has
  PROFILES ||--o{ REVIEWS : writes
  ENROLLMENTS ||--o{ REVIEWS : "verifies"
  CITIES ||--o{ DISTRICTS : contains
  CITIES ||--o{ LISTINGS : ""
  DISTRICTS ||--o{ LISTINGS : ""

  LISTINGS { uuid id PK  uuid branch_id UK  text slug UK  listing_status status  bigint price_from_minor  int age_min_months  text[] languages  int[] service_ids  int[] approach_ids  availability_level availability_override  text search_document "generated, folded" }
  INQUIRIES { uuid id PK  uuid listing_id FK  inquiry_status status  date child_birth_date  timestamptz consent_share_at }
  REVIEWS { uuid id PK  int rating  review_status status  uuid verified_enrollment_id FK }
```

## 4. ERD — operations & daily care

```mermaid
erDiagram
  BRANCHES ||--o{ CLASSROOMS : has
  AGE_GROUPS ||--o{ CLASSROOMS : ""
  ACADEMIC_YEARS ||--o{ CLASSROOMS : ""
  CLASSROOMS ||--o{ CLASSROOM_STAFF : staffed_by
  ORGANIZATION_MEMBERS ||--o{ CLASSROOM_STAFF : ""
  BRANCHES ||--o{ CHILDREN : registers
  CHILDREN ||--o| CHILD_HEALTH : "restricted"
  CHILDREN ||--o{ CHILD_GUARDIANS : ""
  GUARDIANS ||--o{ CHILD_GUARDIANS : "with permissions"
  PROFILES ||--o{ GUARDIANS : "linked after invite (nullable)"
  CHILDREN ||--o{ ENROLLMENTS : ""
  CLASSROOMS ||--o{ ENROLLMENTS : ""
  FEE_PLANS ||--o{ ENROLLMENTS : ""
  CHILDREN ||--o{ ATTENDANCE_RECORDS : "1 per day"
  CHILDREN ||--o{ DAILY_REPORTS : "1 per day"
  CLASSROOMS ||--o{ LESSON_PLANS : ""
  CHILDREN ||--o{ DEVELOPMENT_OBSERVATIONS : ""
  DEVELOPMENT_DOMAINS ||--o{ DEVELOPMENT_OBSERVATIONS : ""
  BRANCHES ||--o{ MENUS : ""

  CHILD_GUARDIANS { uuid child_id PK  uuid guardian_id PK  bool is_primary  bool can_pickup  bool can_view_reports  bool can_view_finance  bool can_message  bool can_manage_guardians }
  ENROLLMENTS { uuid id PK  enrollment_status status  date starts_on  date ends_on "EXCLUDE overlapping" }
  ATTENDANCE_RECORDS { uuid id PK  date date  attendance_status status  timestamptz check_in_at  uuid picked_up_by_guardian_id }
```

## 5. ERD — finance

```mermaid
erDiagram
  ORGANIZATIONS ||--o{ PAYMENT_METHODS : accepts
  ORGANIZATIONS ||--o{ FEE_PLANS : defines
  ORGANIZATIONS ||--o{ DISCOUNTS : defines
  ENROLLMENTS ||--o{ ENROLLMENT_DISCOUNTS : ""
  DISCOUNTS ||--o{ ENROLLMENT_DISCOUNTS : ""
  CHILDREN ||--o{ INVOICES : "billed for"
  GUARDIANS ||--o{ INVOICES : "bill-to"
  INVOICES ||--|{ INVOICE_LINES : contains
  GUARDIANS ||--o{ PAYMENTS : pays
  PAYMENT_METHODS ||--o{ PAYMENTS : via
  PAYMENTS ||--o{ PAYMENT_ALLOCATIONS : "split across"
  INVOICES ||--o{ PAYMENT_ALLOCATIONS : "settled by"
  ORGANIZATIONS ||--o{ ORG_COUNTERS : "numbering"

  INVOICES { uuid id PK  text number UK "assigned on issue"  invoice_status status  bigint total_minor  bigint paid_minor "confirmed only"  bigint balance_minor "generated"  date due_date }
  PAYMENTS { uuid id PK  bigint amount_minor  payment_status status  payment_method_kind method_kind  uuid reported_by  uuid confirmed_by  text receipt_number UK }
  PAYMENT_ALLOCATIONS { uuid payment_id FK  uuid invoice_id FK  bigint amount_minor }
```

## 6. ERD — communication & platform

```mermaid
erDiagram
  ORGANIZATIONS ||--o{ ANNOUNCEMENTS : publishes
  ANNOUNCEMENTS ||--o{ ANNOUNCEMENT_RECEIPTS : "read/ack"
  ORGANIZATIONS ||--o{ CONVERSATIONS : hosts
  CONVERSATIONS ||--|{ CONVERSATION_PARTICIPANTS : ""
  CONVERSATIONS ||--o{ MESSAGES : ""
  PROFILES ||--o{ NOTIFICATIONS : receives
  PROFILES ||--o{ NOTIFICATION_PREFERENCES : sets
  PROFILES ||--o{ NOTIFICATION_OUTBOX : "delivery to"
  PROFILES ||--o{ SUPPORT_TICKETS : opens
  PROFILES ||--o{ CONTENT_REPORTS : files
  ORGANIZATIONS ||--o{ AUDIT_LOG : "scoped entries"
```

## 7. Key modelling decisions

| Decision | Rationale |
|----------|-----------|
| `organization_id` on every tenant row, composite FKs `(x_id, organization_id)` | RLS predicates are single-column and indexable; composite FKs make cross-tenant references *impossible* at the constraint level (a classroom of org A cannot hold a child of org B) |
| Listing = branch public profile (1:1) | Location, price and availability are branch properties; an org with 3 branches has 3 listings |
| Guardians org-scoped, `user_id` nullable | Staff can register pickup contacts with no account; parents link later by verified phone; a parent at two kindergartens has two guardian rows, one user |
| Health data in `child_health` | Distinct permission (`child.health.*`), separate audit trail, simpler future encryption |
| `daily_reports.entries jsonb` | Entry types evolve quickly; validated by a shared zod schema; whole report is read as a unit. Promote to a table only if cross-child analytics on entries is needed |
| Invoice status stores only `draft/issued/void`; *paid/partial/overdue* are derived (`v_invoice_status`) | Prevents stale "overdue" flags and status/amount disagreement |
| `paid_minor` recomputed from **confirmed** allocations only | Enforces the core business rule in the database |
| Gapless numbering via `org_counters` row lock | Per-org, per-year, concurrency-safe numbering for invoices and receipts |
| No hard deletes of issued invoices, payments, allocations, audit rows | Financial and accountability integrity; corrections are voids with reasons |
| `EXCLUDE` constraint on enrollments | A child cannot hold two overlapping live enrolments in one org |
| `az_fold()` + generated `search_document` + trigram GIN | Diacritic-insensitive Azerbaijani search without an external engine |
| Enums for stable states, text+CHECK for evolving vocabularies | Enum changes need migrations; vocabularies like `meal_type` may grow |

## 8. Indexing strategy

| Access path | Index |
|-------------|-------|
| RLS membership lookup (hottest path) | `organization_members (user_id) where status='active'`, unique `(organization_id, user_id)`, `member_roles (member_id)`, PK on `role_permissions (role, permission)` |
| Teacher scope | `classroom_staff (member_id)`, `enrollments (classroom_id) where status='active'`, `enrollments (child_id)` |
| Guardian scope | `guardians (user_id) where user_id is not null`, `child_guardians (guardian_id)` |
| Marketplace filters | partial `listings (city_id, district_id, price_from_minor) where published and not demo`; GIN on `languages`, `service_ids`, `approach_ids`; GIN trigram on `search_document` |
| Attendance roll call | `attendance_records (classroom_id, date)`, unique `(child_id, date)` |
| Receivables | partial `invoices (organization_id, due_date) where status='issued' and paid_minor < total_minor` |
| Inbox | partial `notifications (user_id, created_at desc) where read_at is null` |
| Dispatcher | partial `notification_outbox (next_attempt_at) where status in ('pending','failed')` |
| Audit | `(organization_id, occurred_at desc)`, BRIN on `occurred_at`; monthly partitioning once > ~10 M rows |

## 9. RLS model

```
                       ┌──────────────────────────────────────────────┐
  policy predicate ──► │ private.has_perm(org, perm, branch)          │ org-wide or branch-scoped roles
                       │ private.has_classroom_perm(classroom, perm)  │ + classroom-scoped roles (teacher, assistant)
                       │ private.has_child_perm(child, perm)          │ via child's live enrolments
                       │ private.guardian_can(child, capability)      │ via child_guardians flags
                       │ private.is_platform_admin(roles[])           │
                       │ private.is_participant(conversation)         │ avoids self-referencing policy recursion
                       └──────────────────────────────────────────────┘
          all: STABLE, SECURITY DEFINER, search_path='', read membership live (suspension is immediate)
```

Rules:
1. **Every** table has RLS enabled *and forced*. No policy = no client access.
2. Finance state changes, invitations, enrolment, review submission and moderation happen only in RPCs;
   clients have no INSERT/UPDATE policies on those tables. Column-level `GRANT UPDATE (cols)` limits
   what plain updates can touch (e.g. organisations cannot self-approve).
3. Write permissions are automatically denied while an organisation is suspended/archived; `*.read` keeps working
   (data access for export and parents).
4. Policies are written `to authenticated` (or `anon` explicitly), never `to public`.
5. **Performance**: per-row helper calls are acceptable at kindergarten scale (hundreds of rows per query),
   because every query is also filtered by `organization_id`/`classroom_id` and the helpers are indexed
   lookups. Phase 0 includes a benchmark (10 k children, 2 M attendance rows); hot paths that regress switch to
   the set-based form `organization_id = any (select private.orgs_with_perm('x'))`, evaluated once per statement.

## 10. Data lifecycle & retention (proposal — subject to legal review)

| Data | Proposal |
|------|----------|
| Child records after withdrawal | Read-only, retained for a period set per organisation policy; then anonymised (name → initials, birth date → year) |
| Child media | Deleted N months after withdrawal unless exported; deletion job by storage prefix |
| Finance records | Retained, never anonymised by default (accounting); period to be confirmed by counsel |
| Inquiries not converted | Contact data purged after 12 months |
| Audit log | Retained ≥ finance retention |
| Account deletion | Profile anonymised; guardian links detached; tenant-owned records remain with the organisation |

## 11. Migration conventions
- `supabase/migrations/<timestamp>_<verb>_<object>.sql`, forward-only, reviewed like code.
- Expand → backfill → switch → contract across releases for destructive changes.
- `supabase gen types typescript` runs in CI; a diff in generated types without a migration fails the build.
- Reference data (`cities`, `districts`, `services`, roles/permissions) is seeded by migrations;
  demo data only by `seed/demo.sql`, never in production.
