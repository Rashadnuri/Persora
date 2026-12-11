-- =============================================================================
-- Presora — draft database schema (design baseline v0.1)
-- Target: Supabase Postgres (15+). Validated locally against PostgreSQL 16 with
-- a minimal `auth` stub (see docs/sql/test-harness.sql).
-- This file is a DESIGN ARTEFACT. In Phase 0 it is split into ordered migrations
-- under supabase/migrations/. Do not apply to production as a single file.
-- Conventions:
--   * uuid PKs (gen_random_uuid), timestamptz for instants, date for calendar facts
--   * every tenant-owned table carries organization_id (+ branch_id where relevant)
--   * money = bigint minor units (qəpik) + currency char(3) default 'AZN'
--   * localized tenant content = jsonb {"az": "...", "ru": "...", "en": "..."}, az required
--   * no hard deletes for finance / child records: status + audit
-- =============================================================================

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;
create extension if not exists btree_gist;
create extension if not exists citext;

create schema if not exists private;   -- not exposed through PostgREST
revoke all on schema private from public;
grant usage on schema private to authenticated, anon;

-- -----------------------------------------------------------------------------
-- 0. Enums
-- -----------------------------------------------------------------------------
create type public.org_status          as enum ('pending_verification','active','suspended','archived');
create type public.verification_status as enum ('not_submitted','submitted','approved','rejected');
create type public.member_status       as enum ('invited','active','suspended','removed');
create type public.org_role            as enum ('owner','admin','branch_manager','admissions','accountant','teacher','assistant');
create type public.platform_role       as enum ('super_admin','moderator','support');
create type public.listing_status      as enum ('draft','pending_review','published','unpublished','rejected');
create type public.availability_level  as enum ('available','limited','waitlist','not_stated');
create type public.inquiry_status      as enum ('new','contacted','visit_scheduled','offered','waitlisted','enrolled','closed_lost');
create type public.visit_status        as enum ('requested','confirmed','rescheduled','cancelled','completed','no_show');
create type public.child_status        as enum ('applicant','active','graduated','withdrawn');
create type public.enrollment_status   as enum ('pending','active','paused','ended');
create type public.attendance_status   as enum ('present','absent','late','excused','sick');
create type public.publish_status      as enum ('draft','published');
create type public.visibility          as enum ('internal','guardians');
create type public.billing_frequency   as enum ('monthly','quarterly','termly','annual','one_time','custom');
create type public.payment_method_kind as enum ('cash','bank_transfer','card_external','other');
create type public.invoice_status      as enum ('draft','issued','void');
create type public.invoice_line_kind   as enum ('tuition','fee','discount','late_fee','adjustment');
create type public.payment_status      as enum ('pending_confirmation','confirmed','rejected','voided');
create type public.discount_kind       as enum ('percent','fixed');
create type public.review_status       as enum ('pending','published','rejected','hidden');
create type public.invitation_kind     as enum ('staff','guardian');
create type public.invitation_status   as enum ('pending','accepted','revoked','expired');
create type public.notification_channel as enum ('in_app','email','sms','push');
create type public.outbox_status       as enum ('pending','processing','sent','failed','dead');
create type public.ticket_status       as enum ('open','pending','resolved','closed');
create type public.subscription_status as enum ('trialing','active','past_due','cancelled');

-- -----------------------------------------------------------------------------
-- 1. Utility functions
-- -----------------------------------------------------------------------------
create or replace function public.az_fold(t text) returns text
language sql immutable parallel safe as $$
  -- translate BEFORE lower(): lower('İ') can yield 'i' + combining dot depending on collation
  select lower(translate(coalesce(t, ''), 'ƏəIıİÖöÜüŞşÇçĞğ', 'EeiiiOoUuSsCcGg'))
$$;

create or replace function private.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;

create or replace function private.has_az(content jsonb) returns boolean
language sql immutable as $$ select content ? 'az' and length(trim(content->>'az')) > 0 $$;

-- -----------------------------------------------------------------------------
-- 2. Identity
-- -----------------------------------------------------------------------------
create table public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  full_name     text,
  phone         text,                       -- E.164, mirrored from auth for display
  email         citext,
  locale        text not null default 'az' check (locale in ('az','ru','en')),
  avatar_path   text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.platform_admins (
  user_id     uuid primary key references public.profiles(id) on delete cascade,
  role        public.platform_role not null,
  created_at  timestamptz not null default now(),
  created_by  uuid references public.profiles(id)
);

create table public.consents (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  kind        text not null check (kind in ('terms','privacy','marketing')),
  version     text not null,
  granted_at  timestamptz not null default now(),
  revoked_at  timestamptz
);
create index on public.consents (user_id, kind);

-- -----------------------------------------------------------------------------
-- 3. Reference data (platform-managed taxonomies)
-- -----------------------------------------------------------------------------
create table public.cities (
  id serial primary key, slug text unique not null, name jsonb not null check (private.has_az(name)), sort int not null default 0
);
create table public.districts (
  id serial primary key, city_id int not null references public.cities(id), slug text not null,
  name jsonb not null check (private.has_az(name)), unique (city_id, slug)
);
create table public.services (               -- e.g. transport, meals, swimming, speech therapy
  id serial primary key, slug text unique not null, name jsonb not null check (private.has_az(name)), icon text
);
create table public.educational_approaches ( -- self-declared tags, never "certified"
  id serial primary key, slug text unique not null, name jsonb not null check (private.has_az(name))
);
create table public.instruction_languages (
  code text primary key,                      -- 'az','ru','en','tr',...
  name jsonb not null check (private.has_az(name))
);

-- -----------------------------------------------------------------------------
-- 4. Tenancy
-- -----------------------------------------------------------------------------
create table public.organizations (
  id                  uuid primary key default gen_random_uuid(),
  slug                text not null unique check (slug ~ '^[a-z0-9]([a-z0-9-]{1,58}[a-z0-9])$'),
  display_name        text not null,
  legal_name          text,
  tax_id              text,                    -- optional; requirement is a business decision
  status              public.org_status not null default 'pending_verification',
  verification_status public.verification_status not null default 'not_submitted',
  verified_at         timestamptz,
  default_locale      text not null default 'az',
  currency            char(3) not null default 'AZN',
  timezone            text not null default 'Asia/Baku',
  is_demo             boolean not null default false,
  suspended_reason    text,
  created_by          uuid references public.profiles(id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create table public.branches (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name            text not null,
  city_id         int references public.cities(id),
  district_id     int references public.districts(id),
  address_line    text,
  latitude        numeric(9,6),
  longitude       numeric(9,6),
  phone           text,
  email           citext,
  opening_hours   jsonb not null default '{}'::jsonb,   -- {"mon":[["08:00","19:00"]],...}
  timezone        text not null default 'Asia/Baku',
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (id, organization_id)            -- allows composite FKs that pin org consistency
);
create index on public.branches (organization_id);

create table public.roles (                   -- system roles, seeded, not tenant-editable in MVP
  key              public.org_role primary key,
  classroom_scoped boolean not null default false,
  label            jsonb not null
);
create table public.permissions (
  key         text primary key,               -- e.g. 'finance.payment.confirm'
  description text not null
);
create table public.role_permissions (
  role       public.org_role not null references public.roles(key),
  permission text not null references public.permissions(key),
  primary key (role, permission)
);

create table public.organization_members (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id         uuid not null references public.profiles(id) on delete cascade,
  status          public.member_status not null default 'active',
  job_title       text,
  joined_at       timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (organization_id, user_id),
  unique (id, organization_id)
);
create index on public.organization_members (user_id) where status = 'active';

create table public.member_roles (
  id              uuid primary key default gen_random_uuid(),
  member_id       uuid not null,
  organization_id uuid not null,
  role            public.org_role not null references public.roles(key),
  branch_id       uuid,                        -- NULL = organization-wide
  created_at      timestamptz not null default now(),
  created_by      uuid references public.profiles(id),
  foreign key (member_id, organization_id) references public.organization_members(id, organization_id) on delete cascade,
  foreign key (branch_id, organization_id) references public.branches(id, organization_id) on delete cascade,
  check (role not in ('owner') or branch_id is null)
);
create unique index member_roles_unique on public.member_roles (member_id, role, branch_id) nulls not distinct;
create index on public.member_roles (member_id);

create table public.invitations (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  kind            public.invitation_kind not null,
  email           citext,
  phone           text,
  role            public.org_role,             -- staff invites
  branch_id       uuid,
  guardian_id     uuid,                        -- guardian invites (FK added below)
  token_hash      bytea not null unique,       -- sha256(token); raw token never stored
  status          public.invitation_status not null default 'pending',
  expires_at      timestamptz not null default now() + interval '7 days',
  invited_by      uuid not null references public.profiles(id),
  accepted_by     uuid references public.profiles(id),
  accepted_at     timestamptz,
  created_at      timestamptz not null default now(),
  check (email is not null or phone is not null),
  check ((kind = 'staff' and role is not null) or (kind = 'guardian' and guardian_id is not null))
);
create index on public.invitations (organization_id, status);

-- -----------------------------------------------------------------------------
-- 5. Marketplace
-- -----------------------------------------------------------------------------
create table public.listings (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null,
  branch_id          uuid not null unique,
  slug               text not null unique check (slug ~ '^[a-z0-9-]{3,80}$'),
  status             public.listing_status not null default 'draft',
  name               text not null,
  headline           jsonb not null default '{}'::jsonb,
  description        jsonb not null default '{}'::jsonb,
  city_id            int references public.cities(id),
  district_id        int references public.districts(id),
  age_min_months     int check (age_min_months >= 0),
  age_max_months     int check (age_max_months <= 96),
  price_from_minor   bigint check (price_from_minor >= 0),
  price_to_minor     bigint,
  price_period       public.billing_frequency default 'monthly',
  price_includes     jsonb not null default '{}'::jsonb,
  languages          text[] not null default '{}',
  service_ids        int[]  not null default '{}',
  approach_ids       int[]  not null default '{}',
  daily_schedule     jsonb not null default '[]'::jsonb,
  facilities         jsonb not null default '[]'::jsonb,
  availability_override public.availability_level,
  contact_phone      text,
  contact_email      citext,
  video_urls         text[] not null default '{}',   -- allow-listed embed hosts only (app + check below)
  rating_avg         numeric(3,2),
  rating_count       int not null default 0,
  is_demo            boolean not null default false,
  published_at       timestamptz,
  search_document    text generated always as (
                       public.az_fold(name || ' ' || coalesce(headline->>'az','') || ' ' ||
                                      coalesce(headline->>'ru','') || ' ' || coalesce(headline->>'en',''))
                     ) stored,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  foreign key (branch_id, organization_id) references public.branches(id, organization_id) on delete cascade,
  check (price_to_minor is null or price_to_minor >= price_from_minor),
  check (age_max_months is null or age_min_months is null or age_max_months >= age_min_months),
  check (status <> 'published' or private.has_az(headline))
);
create index listings_public_idx on public.listings (city_id, district_id, price_from_minor) where status = 'published' and not is_demo;
create index listings_trgm_idx   on public.listings using gin (search_document gin_trgm_ops);
create index listings_lang_idx   on public.listings using gin (languages);
create index listings_svc_idx    on public.listings using gin (service_ids);
create index listings_appr_idx   on public.listings using gin (approach_ids);
create index on public.listings (organization_id);

create table public.listing_media (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  listing_id      uuid not null references public.listings(id) on delete cascade,
  storage_path    text not null,
  alt_text        jsonb not null default '{}'::jsonb,
  sort            int not null default 0,
  is_cover        boolean not null default false,
  created_at      timestamptz not null default now()
);
create index on public.listing_media (listing_id, sort);

create table public.listing_programs (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  listing_id      uuid not null references public.listings(id) on delete cascade,
  title           jsonb not null check (private.has_az(title)),
  description     jsonb not null default '{}'::jsonb,
  age_min_months  int, age_max_months int,
  price_minor     bigint, sort int not null default 0
);
create index on public.listing_programs (listing_id);

create table public.favorites (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);

create table public.inquiries (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null,
  branch_id         uuid not null,
  listing_id        uuid not null references public.listings(id),
  parent_user_id    uuid references public.profiles(id) on delete set null,
  contact_name      text not null,
  contact_phone     text not null,
  contact_email     citext,
  child_first_name  text,
  child_birth_date  date,
  desired_start     date,
  message           text check (length(message) <= 2000),
  preferred_language text,
  status            public.inquiry_status not null default 'new',
  assigned_member_id uuid,
  consent_share_at  timestamptz not null,        -- explicit consent to share contact with kindergarten
  source            text not null default 'marketplace',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  foreign key (branch_id, organization_id) references public.branches(id, organization_id)
);
create index on public.inquiries (organization_id, branch_id, status, created_at desc);
create index on public.inquiries (parent_user_id);

create table public.visit_requests (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null,
  branch_id        uuid not null,
  inquiry_id       uuid not null references public.inquiries(id) on delete cascade,
  preferred_slots  tstzrange[] not null check (cardinality(preferred_slots) between 1 and 3),
  confirmed_slot   tstzrange,
  status           public.visit_status not null default 'requested',
  staff_note       text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (branch_id, organization_id) references public.branches(id, organization_id)
);
create index on public.visit_requests (organization_id, branch_id, status);

-- -----------------------------------------------------------------------------
-- 6. Operations: structure, children, guardians, enrollment
-- -----------------------------------------------------------------------------
create table public.academic_years (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null, starts_on date not null, ends_on date not null,
  check (ends_on > starts_on)
);

create table public.age_groups (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name jsonb not null check (private.has_az(name)),
  min_months int not null, max_months int not null,
  check (max_months >= min_months)
);

create table public.classrooms (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null,
  branch_id        uuid not null,
  academic_year_id uuid references public.academic_years(id),
  age_group_id     uuid references public.age_groups(id),
  name             text not null,
  capacity         int not null check (capacity > 0),
  is_active        boolean not null default true,
  created_at       timestamptz not null default now(),
  foreign key (branch_id, organization_id) references public.branches(id, organization_id),
  unique (id, organization_id)
);
create index on public.classrooms (organization_id, branch_id) where is_active;

create table public.classroom_staff (
  classroom_id    uuid not null,
  member_id       uuid not null,
  organization_id uuid not null,
  is_lead         boolean not null default false,
  primary key (classroom_id, member_id),
  foreign key (classroom_id, organization_id) references public.classrooms(id, organization_id) on delete cascade,
  foreign key (member_id, organization_id) references public.organization_members(id, organization_id) on delete cascade
);
create index on public.classroom_staff (member_id);

create table public.children (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  branch_id       uuid not null,
  first_name      text not null,
  last_name       text not null,
  patronymic      text,
  birth_date      date not null,
  gender          text check (gender in ('female','male','unspecified')),
  photo_path      text,
  status          public.child_status not null default 'applicant',
  media_consent   boolean not null default false,   -- set only via guardian consent flow
  source_inquiry_id uuid references public.inquiries(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  foreign key (branch_id, organization_id) references public.branches(id, organization_id),
  unique (id, organization_id)
);
create index on public.children (organization_id, branch_id, status);
create index children_name_trgm on public.children using gin (public.az_fold(first_name || ' ' || last_name) gin_trgm_ops);

create table public.child_health (             -- tier-1 data, separate table, stricter policy
  child_id         uuid primary key,
  organization_id  uuid not null,
  allergies        text,
  conditions       text,
  medications      text,
  dietary_notes    text,
  emergency_notes  text,
  updated_at       timestamptz not null default now(),
  updated_by       uuid references public.profiles(id),
  foreign key (child_id, organization_id) references public.children(id, organization_id) on delete cascade
);

create table public.guardians (                -- org-scoped contact; user link optional
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id         uuid references public.profiles(id) on delete set null,
  full_name       text not null,
  phone           text,
  email           citext,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (id, organization_id)
);
create index on public.guardians (user_id) where user_id is not null;
create index on public.guardians (organization_id, phone);

alter table public.invitations
  add foreign key (guardian_id) references public.guardians(id) on delete cascade;

create table public.child_guardians (
  child_id              uuid not null,
  guardian_id           uuid not null,
  organization_id       uuid not null,
  relationship          text not null,      -- mother, father, grandparent, legal_guardian, other
  is_primary            boolean not null default false,
  is_legal_guardian     boolean not null default false,
  can_pickup            boolean not null default true,
  can_view_reports      boolean not null default true,
  can_view_finance      boolean not null default false,
  can_message           boolean not null default true,
  can_manage_guardians  boolean not null default false,
  receives_notifications boolean not null default true,
  is_active             boolean not null default true,
  created_at            timestamptz not null default now(),
  primary key (child_id, guardian_id),
  foreign key (child_id, organization_id)    references public.children(id, organization_id) on delete cascade,
  foreign key (guardian_id, organization_id) references public.guardians(id, organization_id) on delete cascade
);
create index on public.child_guardians (guardian_id);
create unique index one_primary_guardian on public.child_guardians (child_id) where is_primary and is_active;

create table public.fee_plans (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations(id) on delete cascade,
  branch_id         uuid,                     -- NULL = all branches
  name              jsonb not null check (private.has_az(name)),
  amount_minor      bigint not null check (amount_minor >= 0),
  currency          char(3) not null default 'AZN',
  frequency         public.billing_frequency not null,
  due_day           int check (due_day between 1 and 28),
  grace_days        int not null default 0 check (grace_days >= 0),
  late_fee_policy   jsonb not null default '{"type":"none"}'::jsonb,  -- {"type":"fixed","amount_minor":500} | {"type":"percent","bps":200}
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  foreign key (branch_id, organization_id) references public.branches(id, organization_id)
);

create table public.enrollments (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  branch_id       uuid not null,
  child_id        uuid not null,
  classroom_id    uuid not null,
  fee_plan_id     uuid references public.fee_plans(id),
  status          public.enrollment_status not null default 'pending',
  starts_on       date not null,
  ends_on         date,
  end_reason      text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  foreign key (child_id, organization_id)     references public.children(id, organization_id),
  foreign key (classroom_id, organization_id) references public.classrooms(id, organization_id),
  foreign key (branch_id, organization_id)    references public.branches(id, organization_id),
  check (ends_on is null or ends_on >= starts_on),
  constraint no_overlapping_enrollments exclude using gist (
    child_id with =, daterange(starts_on, ends_on, '[]') with &&
  ) where (status in ('pending','active','paused'))
);
create index on public.enrollments (classroom_id) where status = 'active';
create index on public.enrollments (child_id);

-- -----------------------------------------------------------------------------
-- 7. Daily operations
-- -----------------------------------------------------------------------------
create table public.attendance_records (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null,
  branch_id          uuid not null,
  classroom_id       uuid not null,
  child_id           uuid not null,
  date               date not null,
  status             public.attendance_status not null,
  check_in_at        timestamptz,
  check_out_at       timestamptz,
  checked_in_by      uuid references public.profiles(id),
  checked_out_by     uuid references public.profiles(id),
  picked_up_by_guardian_id uuid references public.guardians(id),
  note               text,
  updated_at         timestamptz not null default now(),
  unique (child_id, date),
  foreign key (child_id, organization_id)     references public.children(id, organization_id),
  foreign key (classroom_id, organization_id) references public.classrooms(id, organization_id),
  check (check_out_at is null or check_in_at is null or check_out_at >= check_in_at)
);
create index on public.attendance_records (classroom_id, date);
create index on public.attendance_records (organization_id, branch_id, date);

create table public.daily_reports (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  branch_id       uuid not null,
  classroom_id    uuid not null,
  child_id        uuid not null,
  date            date not null,
  status          public.publish_status not null default 'draft',
  mood            text check (mood in ('great','good','okay','unsettled','unwell')),
  summary         text,
  entries         jsonb not null default '[]'::jsonb,  -- [{kind:'meal'|'nap'|'toilet'|'activity'|'medication'|'note', ...}] validated by zod
  media_paths     text[] not null default '{}',
  author_id       uuid references public.profiles(id),
  published_at    timestamptz,
  updated_at      timestamptz not null default now(),
  unique (child_id, date),
  foreign key (child_id, organization_id)     references public.children(id, organization_id),
  foreign key (classroom_id, organization_id) references public.classrooms(id, organization_id)
);
create index on public.daily_reports (classroom_id, date);

create table public.menus (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  branch_id       uuid not null,
  date            date not null,
  meal_type       text not null check (meal_type in ('breakfast','snack_am','lunch','snack_pm','dinner')),
  items           jsonb not null,               -- [{name:{az,ru,en}, allergens:['milk','nuts']}]
  unique (branch_id, date, meal_type),
  foreign key (branch_id, organization_id) references public.branches(id, organization_id)
);

create table public.lesson_plans (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  branch_id       uuid not null,
  classroom_id    uuid not null,
  date            date not null,
  title           text not null,
  objectives      text,
  activities      jsonb not null default '[]'::jsonb,
  materials       text,
  visibility      public.visibility not null default 'internal',
  author_id       uuid references public.profiles(id),
  created_at      timestamptz not null default now(),
  foreign key (classroom_id, organization_id) references public.classrooms(id, organization_id)
);
create index on public.lesson_plans (classroom_id, date);

create table public.development_domains (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name jsonb not null check (private.has_az(name)), sort int not null default 0
);

create table public.development_observations (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  child_id        uuid not null,
  domain_id       uuid references public.development_domains(id),
  kind            text not null check (kind in ('observation','feedback','assessment')),
  level           text,                         -- org-defined scale label, no platform-imposed scoring
  body            text not null,
  media_paths     text[] not null default '{}',
  visibility      public.visibility not null default 'internal',
  observed_on     date not null,
  author_id       uuid references public.profiles(id),
  created_at      timestamptz not null default now(),
  foreign key (child_id, organization_id) references public.children(id, organization_id)
);
create index on public.development_observations (child_id, observed_on desc);

-- -----------------------------------------------------------------------------
-- 8. Finance (ledger; no gateway)
-- -----------------------------------------------------------------------------
create table public.payment_methods (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  kind            public.payment_method_kind not null,
  label           jsonb not null check (private.has_az(label)),
  instructions    jsonb not null default '{}'::jsonb,   -- e.g. bank details text shown to parents
  is_active       boolean not null default true,
  unique (id, organization_id)
);

create table public.discounts (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name            jsonb not null check (private.has_az(name)),
  kind            public.discount_kind not null,
  value           bigint not null check (value > 0),  -- percent in basis points, or minor units
  reason_code     text not null default 'custom',     -- sibling, early_payment, staff, custom
  valid_from      date, valid_to date,
  is_active       boolean not null default true,
  check (kind <> 'percent' or value <= 10000)
);

create table public.enrollment_discounts (
  enrollment_id   uuid not null references public.enrollments(id) on delete cascade,
  discount_id     uuid not null references public.discounts(id),
  organization_id uuid not null,
  primary key (enrollment_id, discount_id)
);

create table public.org_counters (            -- gapless numbering per org / kind / year
  organization_id uuid not null references public.organizations(id) on delete cascade,
  kind            text not null check (kind in ('invoice','receipt')),
  year            int not null,
  next_value      int not null default 1,
  primary key (organization_id, kind, year)
);

create table public.invoices (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null,
  branch_id           uuid not null,
  child_id            uuid not null,
  enrollment_id       uuid references public.enrollments(id),
  bill_to_guardian_id uuid,
  number              text,                       -- assigned on issue, e.g. INV-2026-000123
  status              public.invoice_status not null default 'draft',
  period_start        date, period_end date,
  issue_date          date,
  due_date            date,
  currency            char(3) not null default 'AZN',
  subtotal_minor      bigint not null default 0,
  discount_minor      bigint not null default 0,
  total_minor         bigint not null default 0 check (total_minor >= 0),
  paid_minor          bigint not null default 0 check (paid_minor >= 0),   -- maintained from CONFIRMED allocations only
  balance_minor       bigint generated always as (total_minor - paid_minor) stored,
  notes               text,
  generation_key      text,                       -- idempotency for bulk runs: enrollment:period
  issued_by           uuid references public.profiles(id),
  issued_at           timestamptz,
  voided_by           uuid references public.profiles(id),
  voided_at           timestamptz,
  void_reason         text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  foreign key (child_id, organization_id)  references public.children(id, organization_id),
  foreign key (branch_id, organization_id) references public.branches(id, organization_id),
  foreign key (bill_to_guardian_id, organization_id) references public.guardians(id, organization_id),
  unique (organization_id, number),
  unique (organization_id, generation_key),
  unique (id, organization_id),
  check (paid_minor <= total_minor),
  check (status <> 'void' or void_reason is not null),
  check (status = 'draft' or (number is not null and issue_date is not null and due_date is not null))
);
create index on public.invoices (organization_id, branch_id, status, due_date);
create index invoices_open_idx on public.invoices (organization_id, due_date) where status = 'issued' and paid_minor < total_minor;
create index on public.invoices (child_id);

create table public.invoice_lines (
  id                uuid primary key default gen_random_uuid(),
  invoice_id        uuid not null,
  organization_id   uuid not null,
  kind              public.invoice_line_kind not null,
  description       text not null,
  quantity          numeric(10,2) not null default 1 check (quantity > 0),
  unit_amount_minor bigint not null,
  amount_minor      bigint not null,            -- negative for discounts
  fee_plan_id       uuid references public.fee_plans(id),
  discount_id       uuid references public.discounts(id),
  sort              int not null default 0,
  foreign key (invoice_id, organization_id) references public.invoices(id, organization_id) on delete cascade
);
create index on public.invoice_lines (invoice_id);

create table public.payments (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null,
  branch_id          uuid not null,
  payer_guardian_id  uuid,
  child_id           uuid,
  amount_minor       bigint not null check (amount_minor > 0),
  currency           char(3) not null default 'AZN',
  method_id          uuid not null,
  method_kind        public.payment_method_kind not null,   -- snapshot
  paid_on            date not null,                         -- date the payer says it was paid
  external_reference text,                                  -- bank ref, card slip no.
  evidence_path      text,
  status             public.payment_status not null default 'pending_confirmation',
  reported_by        uuid not null references public.profiles(id),
  reported_by_guardian boolean not null default false,
  confirmed_by       uuid references public.profiles(id),
  confirmed_at       timestamptz,
  confirmed_via      text check (confirmed_via in ('staff','integration')),
  receipt_number     text,
  rejected_reason    text,
  voided_by          uuid references public.profiles(id),
  voided_at          timestamptz,
  void_reason        text,
  created_at         timestamptz not null default now(),
  foreign key (method_id, organization_id)  references public.payment_methods(id, organization_id),
  foreign key (branch_id, organization_id)  references public.branches(id, organization_id),
  foreign key (payer_guardian_id, organization_id) references public.guardians(id, organization_id),
  unique (id, organization_id),
  unique (organization_id, receipt_number),
  check (status <> 'confirmed' or (confirmed_by is not null or confirmed_via = 'integration') and confirmed_at is not null),
  check (status <> 'voided'    or void_reason is not null),
  check (status <> 'rejected'  or rejected_reason is not null)
);
create index on public.payments (organization_id, status, created_at desc);
create index on public.payments (payer_guardian_id);

create table public.payment_allocations (
  id              uuid primary key default gen_random_uuid(),
  payment_id      uuid not null,
  invoice_id      uuid not null,
  organization_id uuid not null,
  amount_minor    bigint not null check (amount_minor > 0),
  created_at      timestamptz not null default now(),
  unique (payment_id, invoice_id),
  foreign key (payment_id, organization_id) references public.payments(id, organization_id),
  foreign key (invoice_id, organization_id) references public.invoices(id, organization_id)
);
create index on public.payment_allocations (invoice_id);

-- -----------------------------------------------------------------------------
-- 9. Communication & notifications
-- -----------------------------------------------------------------------------
create table public.announcements (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id       uuid,           -- NULL = whole org
  classroom_id    uuid,           -- NULL = whole branch
  title           text not null,
  body            text not null,
  requires_ack    boolean not null default false,
  is_urgent       boolean not null default false,
  status          public.publish_status not null default 'draft',
  published_at    timestamptz,
  author_id       uuid references public.profiles(id),
  created_at      timestamptz not null default now(),
  check (classroom_id is null or branch_id is not null)
);
create index on public.announcements (organization_id, branch_id, classroom_id, published_at desc);

create table public.announcement_receipts (
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  user_id         uuid not null references public.profiles(id) on delete cascade,
  read_at         timestamptz, acknowledged_at timestamptz,
  primary key (announcement_id, user_id)
);

create table public.conversations (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id       uuid,
  child_id        uuid,            -- conversations are about a child: keeps access auditable
  subject         text,
  created_by      uuid not null references public.profiles(id),
  last_message_at timestamptz,
  created_at      timestamptz not null default now()
);
create table public.conversation_participants (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id         uuid not null references public.profiles(id) on delete cascade,
  side            text not null check (side in ('staff','guardian')),
  last_read_at    timestamptz,
  muted           boolean not null default false,
  primary key (conversation_id, user_id)
);
create index on public.conversation_participants (user_id);
create table public.messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  organization_id uuid not null,
  sender_id       uuid not null references public.profiles(id),
  body            text not null check (length(body) between 1 and 5000),
  attachment_paths text[] not null default '{}',
  created_at      timestamptz not null default now(),
  edited_at       timestamptz, deleted_at timestamptz
);
create index on public.messages (conversation_id, created_at desc);

create table public.notifications (            -- in-app inbox
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete cascade,
  category        text not null,
  title_key       text not null,
  params          jsonb not null default '{}'::jsonb,
  link            text,
  read_at         timestamptz,
  created_at      timestamptz not null default now()
);
create index notifications_unread_idx on public.notifications (user_id, created_at desc) where read_at is null;

create table public.notification_preferences (
  user_id  uuid not null references public.profiles(id) on delete cascade,
  category text not null,
  channel  public.notification_channel not null,
  enabled  boolean not null,
  primary key (user_id, category, channel)
);

create table public.notification_outbox (
  id               bigint generated always as identity primary key,
  event_type       text not null,
  organization_id  uuid,
  recipient_user_id uuid references public.profiles(id) on delete cascade,
  channel          public.notification_channel not null,
  payload          jsonb not null,
  idempotency_key  text not null unique,
  status           public.outbox_status not null default 'pending',
  attempts         int not null default 0,
  next_attempt_at  timestamptz not null default now(),
  last_error       text,
  created_at       timestamptz not null default now(),
  sent_at          timestamptz
);
create index outbox_due_idx on public.notification_outbox (next_attempt_at) where status in ('pending','failed');

-- -----------------------------------------------------------------------------
-- 10. Reviews, moderation, platform
-- -----------------------------------------------------------------------------
create table public.reviews (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  listing_id       uuid not null references public.listings(id) on delete cascade,
  author_user_id   uuid not null references public.profiles(id) on delete cascade,
  verified_enrollment_id uuid references public.enrollments(id),
  rating           int not null check (rating between 1 and 5),
  sub_ratings      jsonb not null default '{}'::jsonb,
  body             text not null check (length(body) between 30 and 3000),
  status           public.review_status not null default 'pending',
  moderation_note  text,
  moderated_by     uuid references public.profiles(id),
  org_response     text,
  org_response_at  timestamptz,
  created_at       timestamptz not null default now(),
  unique (listing_id, author_user_id)
);
create index on public.reviews (listing_id, status, created_at desc);

create table public.content_reports (
  id          uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('review','listing','message','listing_media')),
  target_id   uuid not null,
  reporter_id uuid references public.profiles(id) on delete set null,
  reason      text not null,
  status      public.ticket_status not null default 'open',
  resolved_by uuid references public.profiles(id),
  created_at  timestamptz not null default now()
);

create table public.verification_requests (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  submitted_by    uuid not null references public.profiles(id),
  checklist       jsonb not null default '{}'::jsonb,  -- items defined by business policy (open decision)
  document_paths  text[] not null default '{}',
  status          public.verification_status not null default 'submitted',
  reviewer_id     uuid references public.profiles(id),
  decision_note   text,
  created_at      timestamptz not null default now(),
  decided_at      timestamptz
);

create table public.plans (
  code         text primary key,
  name         jsonb not null,
  limits       jsonb not null default '{}'::jsonb,   -- {"branches":1,"children":60}
  features     text[] not null default '{}',
  price_minor  bigint, currency char(3) default 'AZN',
  is_public    boolean not null default true
);
create table public.organization_subscriptions (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  plan_code       text not null references public.plans(code),
  status          public.subscription_status not null,
  current_period_start date not null,
  current_period_end   date not null,
  notes           text,
  created_at      timestamptz not null default now()
);
create unique index one_live_subscription on public.organization_subscriptions (organization_id) where status in ('trialing','active','past_due');

create table public.support_tickets (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete set null,
  opened_by       uuid not null references public.profiles(id),
  category        text not null check (category in ('complaint','technical','billing','account','safety','other')),
  subject         text not null,
  body            text not null,
  status          public.ticket_status not null default 'open',
  priority        text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  assigned_to     uuid references public.profiles(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table public.audit_log (
  id              bigint generated always as identity primary key,
  occurred_at     timestamptz not null default now(),
  actor_user_id   uuid,
  organization_id uuid,
  action          text not null,           -- 'INSERT'|'UPDATE'|'DELETE' or domain verb 'payment.confirm'
  entity_type     text not null,
  entity_id       text,
  before          jsonb,
  after           jsonb,
  request_id      text
);
create index on public.audit_log (organization_id, occurred_at desc);
create index on public.audit_log (entity_type, entity_id);
create index audit_log_brin on public.audit_log using brin (occurred_at);

-- -----------------------------------------------------------------------------
-- 11. Authorization helpers (SECURITY DEFINER, private schema)
-- -----------------------------------------------------------------------------
create or replace function private.is_platform_admin(p_roles public.platform_role[] default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.platform_admins pa
    where pa.user_id = (select auth.uid())
      and (p_roles is null or pa.role = any(p_roles))
  )
$$;

create or replace function private.is_org_member(p_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = p_org and m.user_id = (select auth.uid()) and m.status = 'active'
  )
$$;

-- Non-classroom-scoped permission. p_branch NULL => only org-wide assignments qualify.
-- Write permissions are denied while the organization is suspended/archived.
create or replace function private.has_perm(p_org uuid, p_perm text, p_branch uuid default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.organization_members m
    join public.organizations o   on o.id = m.organization_id
    join public.member_roles r    on r.member_id = m.id
    join public.roles ro          on ro.key = r.role and not ro.classroom_scoped
    join public.role_permissions rp on rp.role = r.role and rp.permission = p_perm
    where m.organization_id = p_org
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and (r.branch_id is null or r.branch_id = p_branch)
      and (o.status in ('pending_verification','active') or p_perm like '%.read')
  )
$$;

-- Classroom-scoped roles (teacher/assistant) get the permission only in assigned classrooms.
create or replace function private.has_classroom_perm(p_classroom uuid, p_perm text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.classrooms c
    where c.id = p_classroom
      and (
        private.has_perm(c.organization_id, p_perm, c.branch_id)
        or exists (
          select 1
          from public.classroom_staff cs
          join public.organization_members m on m.id = cs.member_id and m.status = 'active'
          join public.organizations o on o.id = m.organization_id
          join public.member_roles r on r.member_id = m.id
          join public.roles ro on ro.key = r.role and ro.classroom_scoped
          join public.role_permissions rp on rp.role = r.role and rp.permission = p_perm
          where cs.classroom_id = c.id and m.user_id = (select auth.uid())
            and (o.status in ('pending_verification','active') or p_perm like '%.read')
        )
      )
  )
$$;

create or replace function private.has_child_perm(p_child uuid, p_perm text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.children ch
    where ch.id = p_child
      and (
        private.has_perm(ch.organization_id, p_perm, ch.branch_id)
        or exists (
          select 1 from public.enrollments e
          where e.child_id = ch.id and e.status in ('pending','active','paused')
            and private.has_classroom_perm(e.classroom_id, p_perm)
        )
      )
  )
$$;

-- Guardian capability on a child: 'view' | 'reports' | 'finance' | 'message' | 'manage_guardians'
create or replace function private.guardian_can(p_child uuid, p_cap text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.child_guardians cg
    join public.guardians g on g.id = cg.guardian_id
    where cg.child_id = p_child and cg.is_active
      and g.user_id = (select auth.uid())
      and case p_cap
            when 'view'             then true
            when 'reports'          then cg.can_view_reports
            when 'finance'          then cg.can_view_finance
            when 'message'          then cg.can_message
            when 'manage_guardians' then cg.can_manage_guardians
            else false
          end
  )
$$;


-- -----------------------------------------------------------------------------
-- 12. Row Level Security
-- Every table has RLS enabled. Tables with no policy are deny-all for clients
-- and reachable only through SECURITY DEFINER RPCs or the service role.
-- -----------------------------------------------------------------------------
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
    execute format('alter table public.%I force row level security', t.tablename);
  end loop;
end $$;

-- Profiles: self; co-members can read basic profile of colleagues/guardians via RPC views (P1).
create policy profiles_self_select on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy profiles_self_update on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy profiles_admin_select on public.profiles for select to authenticated using ((select private.is_platform_admin()));

create policy platform_admins_self on public.platform_admins for select to authenticated using (user_id = (select auth.uid()));
create policy consents_self on public.consents for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Reference data: world-readable
create policy cities_read    on public.cities                 for select to anon, authenticated using (true);
create policy districts_read on public.districts              for select to anon, authenticated using (true);
create policy services_read  on public.services               for select to anon, authenticated using (true);
create policy approach_read  on public.educational_approaches for select to anon, authenticated using (true);
create policy langs_read     on public.instruction_languages  for select to anon, authenticated using (true);
create policy roles_read     on public.roles                  for select to authenticated using (true);
create policy perms_read     on public.permissions            for select to authenticated using (true);
create policy role_perms_read on public.role_permissions      for select to authenticated using (true);

-- Organizations
create policy org_member_read on public.organizations for select to authenticated
  using ((select private.is_org_member(id)) or (select private.is_platform_admin()));
create policy org_settings_update on public.organizations for update to authenticated
  using ((select private.has_perm(id, 'org.settings.manage')))
  with check ((select private.has_perm(id, 'org.settings.manage')));
-- status / verification columns are changed only via admin RPC; enforced by column privileges:
revoke update on public.organizations from authenticated;
grant update (display_name, legal_name, tax_id, default_locale, timezone) on public.organizations to authenticated;

-- Branches
create policy branch_member_read on public.branches for select to authenticated
  using ((select private.is_org_member(organization_id)) or (select private.is_platform_admin()));
create policy branch_manage on public.branches for all to authenticated
  using ((select private.has_perm(organization_id, 'org.branches.manage')))
  with check ((select private.has_perm(organization_id, 'org.branches.manage')));

-- Members & roles
create policy members_read on public.organization_members for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_perm(organization_id, 'staff.read')) or (select private.is_platform_admin()));
create policy members_manage on public.organization_members for update to authenticated
  using ((select private.has_perm(organization_id, 'staff.manage')))
  with check ((select private.has_perm(organization_id, 'staff.manage')));
create policy member_roles_read on public.member_roles for select to authenticated
  using ((select private.has_perm(organization_id, 'staff.read'))
         or exists (select 1 from public.organization_members m where m.id = member_id and m.user_id = (select auth.uid())));
-- role grants go through RPC assign_role() which forbids escalation (cannot grant 'owner' unless owner, cannot grant above own scope)

create policy invitations_manage on public.invitations for select to authenticated
  using ((select private.has_perm(organization_id, 'staff.manage')) or (select private.has_perm(organization_id, 'guardian.manage', branch_id)));

-- Listings: public sees published, non-demo-in-production (demo handled by app env flag + is_demo filter)
create policy listings_public_read on public.listings for select to anon, authenticated
  using (status = 'published');
create policy listings_org_read on public.listings for select to authenticated
  using ((select private.has_perm(organization_id, 'listing.read', branch_id)));
create policy listings_org_write on public.listings for update to authenticated
  using ((select private.has_perm(organization_id, 'listing.manage', branch_id)))
  with check ((select private.has_perm(organization_id, 'listing.manage', branch_id)) and status in ('draft','pending_review','unpublished'));
-- 'published' is set only by platform moderation RPC after org verification.

create policy listing_media_public on public.listing_media for select to anon, authenticated
  using (exists (select 1 from public.listings l where l.id = listing_id and l.status = 'published'));
create policy listing_media_org on public.listing_media for all to authenticated
  using ((select private.has_perm(organization_id, 'listing.manage')))
  with check ((select private.has_perm(organization_id, 'listing.manage')));
create policy listing_programs_public on public.listing_programs for select to anon, authenticated
  using (exists (select 1 from public.listings l where l.id = listing_id and l.status = 'published'));
create policy listing_programs_org on public.listing_programs for all to authenticated
  using ((select private.has_perm(organization_id, 'listing.manage')))
  with check ((select private.has_perm(organization_id, 'listing.manage')));

create policy favorites_self on public.favorites for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Inquiries: created through RPC submit_inquiry (rate-limited, captcha) — no direct insert policy.
create policy inquiries_parent_read on public.inquiries for select to authenticated using (parent_user_id = (select auth.uid()));
create policy inquiries_org_read on public.inquiries for select to authenticated
  using ((select private.has_perm(organization_id, 'enrollment.read', branch_id)));
create policy inquiries_org_update on public.inquiries for update to authenticated
  using ((select private.has_perm(organization_id, 'enrollment.manage', branch_id)))
  with check ((select private.has_perm(organization_id, 'enrollment.manage', branch_id)));

create policy visits_parent_read on public.visit_requests for select to authenticated
  using (exists (select 1 from public.inquiries i where i.id = inquiry_id and i.parent_user_id = (select auth.uid())));
create policy visits_org on public.visit_requests for all to authenticated
  using ((select private.has_perm(organization_id, 'enrollment.manage', branch_id)))
  with check ((select private.has_perm(organization_id, 'enrollment.manage', branch_id)));

-- Structure
create policy ay_read on public.academic_years for select to authenticated using ((select private.is_org_member(organization_id)));
create policy ay_manage on public.academic_years for all to authenticated
  using ((select private.has_perm(organization_id, 'classroom.manage'))) with check ((select private.has_perm(organization_id, 'classroom.manage')));
create policy ag_read on public.age_groups for select to authenticated using ((select private.is_org_member(organization_id)));
create policy ag_manage on public.age_groups for all to authenticated
  using ((select private.has_perm(organization_id, 'classroom.manage'))) with check ((select private.has_perm(organization_id, 'classroom.manage')));
create policy classrooms_read on public.classrooms for select to authenticated using ((select private.is_org_member(organization_id)));
create policy classrooms_manage on public.classrooms for all to authenticated
  using ((select private.has_perm(organization_id, 'classroom.manage', branch_id)))
  with check ((select private.has_perm(organization_id, 'classroom.manage', branch_id)));
create policy classroom_staff_read on public.classroom_staff for select to authenticated using ((select private.is_org_member(organization_id)));
create policy classroom_staff_manage on public.classroom_staff for all to authenticated
  using ((select private.has_perm(organization_id, 'classroom.manage'))) with check ((select private.has_perm(organization_id, 'classroom.manage')));

-- Children
create policy children_staff_read on public.children for select to authenticated
  using ((select private.has_child_perm(id, 'child.read')));
create policy children_guardian_read on public.children for select to authenticated
  using ((select private.guardian_can(id, 'view')));
create policy children_insert on public.children for insert to authenticated
  with check ((select private.has_perm(organization_id, 'child.manage', branch_id)));
create policy children_update on public.children for update to authenticated
  using ((select private.has_perm(organization_id, 'child.manage', branch_id)))
  with check ((select private.has_perm(organization_id, 'child.manage', branch_id)));

create policy child_health_staff on public.child_health for select to authenticated
  using ((select private.has_child_perm(child_id, 'child.health.read')));
create policy child_health_guardian on public.child_health for select to authenticated
  using ((select private.guardian_can(child_id, 'view')));
create policy child_health_write on public.child_health for all to authenticated
  using ((select private.has_child_perm(child_id, 'child.health.manage')))
  with check ((select private.has_child_perm(child_id, 'child.health.manage')));

create policy guardians_staff on public.guardians for select to authenticated
  using ((select private.has_perm(organization_id, 'guardian.read'))
         or exists (select 1 from public.child_guardians cg where cg.guardian_id = id and (select private.has_child_perm(cg.child_id, 'guardian.read'))));
create policy guardians_self on public.guardians for select to authenticated using (user_id = (select auth.uid()));
create policy guardians_manage on public.guardians for all to authenticated
  using ((select private.has_perm(organization_id, 'guardian.manage')))
  with check ((select private.has_perm(organization_id, 'guardian.manage')));

create policy child_guardians_staff on public.child_guardians for select to authenticated
  using ((select private.has_child_perm(child_id, 'guardian.read')));
create policy child_guardians_cofamily on public.child_guardians for select to authenticated
  using ((select private.guardian_can(child_id, 'view')));
create policy child_guardians_manage on public.child_guardians for all to authenticated
  using ((select private.has_child_perm(child_id, 'guardian.manage')))
  with check ((select private.has_child_perm(child_id, 'guardian.manage')));

create policy enrollments_staff on public.enrollments for select to authenticated
  using ((select private.has_child_perm(child_id, 'child.read')));
create policy enrollments_guardian on public.enrollments for select to authenticated
  using ((select private.guardian_can(child_id, 'view')));
-- writes via enroll_child() RPC only

-- Daily operations
create policy attendance_staff_read on public.attendance_records for select to authenticated
  using ((select private.has_classroom_perm(classroom_id, 'attendance.read')));
create policy attendance_staff_write on public.attendance_records for all to authenticated
  using ((select private.has_classroom_perm(classroom_id, 'attendance.write')))
  with check ((select private.has_classroom_perm(classroom_id, 'attendance.write')));
create policy attendance_guardian on public.attendance_records for select to authenticated
  using ((select private.guardian_can(child_id, 'view')));

create policy reports_staff_read on public.daily_reports for select to authenticated
  using ((select private.has_classroom_perm(classroom_id, 'daily_report.read')));
create policy reports_staff_write on public.daily_reports for all to authenticated
  using ((select private.has_classroom_perm(classroom_id, 'daily_report.write')))
  with check ((select private.has_classroom_perm(classroom_id, 'daily_report.write')));
create policy reports_guardian on public.daily_reports for select to authenticated
  using (status = 'published' and (select private.guardian_can(child_id, 'reports')));

create policy menus_member on public.menus for select to authenticated
  using ((select private.is_org_member(organization_id))
         or exists (select 1 from public.children ch where ch.branch_id = menus.branch_id and (select private.guardian_can(ch.id, 'view'))));
create policy menus_manage on public.menus for all to authenticated
  using ((select private.has_perm(organization_id, 'menu.manage', branch_id)))
  with check ((select private.has_perm(organization_id, 'menu.manage', branch_id)));

create policy lessons_staff on public.lesson_plans for select to authenticated
  using ((select private.has_classroom_perm(classroom_id, 'lesson.read')));
create policy lessons_write on public.lesson_plans for all to authenticated
  using ((select private.has_classroom_perm(classroom_id, 'lesson.write')))
  with check ((select private.has_classroom_perm(classroom_id, 'lesson.write')));
create policy lessons_guardian on public.lesson_plans for select to authenticated
  using (visibility = 'guardians' and exists (
    select 1 from public.enrollments e
    where e.classroom_id = lesson_plans.classroom_id and e.status = 'active'
      and (select private.guardian_can(e.child_id, 'reports'))));

create policy dev_domains_read on public.development_domains for select to authenticated using ((select private.is_org_member(organization_id)));
create policy dev_obs_staff on public.development_observations for select to authenticated
  using ((select private.has_child_perm(child_id, 'development.read')));
create policy dev_obs_write on public.development_observations for all to authenticated
  using ((select private.has_child_perm(child_id, 'development.write')))
  with check ((select private.has_child_perm(child_id, 'development.write')));
create policy dev_obs_guardian on public.development_observations for select to authenticated
  using (visibility = 'guardians' and (select private.guardian_can(child_id, 'reports')));

-- Finance: reads via policy; ALL state changes via RPC (no insert/update policies for clients)
create policy pm_read on public.payment_methods for select to authenticated
  using ((select private.is_org_member(organization_id))
         or exists (select 1 from public.guardians g where g.organization_id = payment_methods.organization_id and g.user_id = (select auth.uid())));
create policy pm_manage on public.payment_methods for all to authenticated
  using ((select private.has_perm(organization_id, 'finance.settings.manage')))
  with check ((select private.has_perm(organization_id, 'finance.settings.manage')));
create policy fee_plans_read on public.fee_plans for select to authenticated using ((select private.has_perm(organization_id, 'finance.read', branch_id)));
create policy fee_plans_manage on public.fee_plans for all to authenticated
  using ((select private.has_perm(organization_id, 'finance.settings.manage')))
  with check ((select private.has_perm(organization_id, 'finance.settings.manage')));
create policy discounts_read on public.discounts for select to authenticated using ((select private.has_perm(organization_id, 'finance.read')));
create policy discounts_manage on public.discounts for all to authenticated
  using ((select private.has_perm(organization_id, 'finance.settings.manage')))
  with check ((select private.has_perm(organization_id, 'finance.settings.manage')));
create policy enr_disc_read on public.enrollment_discounts for select to authenticated using ((select private.has_perm(organization_id, 'finance.read')));

create policy invoices_staff on public.invoices for select to authenticated
  using ((select private.has_perm(organization_id, 'finance.read', branch_id)));
create policy invoices_guardian on public.invoices for select to authenticated
  using (status <> 'draft' and (select private.guardian_can(child_id, 'finance')));
create policy invoices_draft_edit on public.invoices for update to authenticated
  using (status = 'draft' and (select private.has_perm(organization_id, 'finance.invoice.manage', branch_id)))
  with check (status = 'draft' and (select private.has_perm(organization_id, 'finance.invoice.manage', branch_id)));
create policy invoice_lines_read on public.invoice_lines for select to authenticated
  using (exists (select 1 from public.invoices i where i.id = invoice_id)); -- inherits invoice visibility via invoices RLS

create policy payments_staff on public.payments for select to authenticated
  using ((select private.has_perm(organization_id, 'finance.read', branch_id)));
create policy payments_guardian on public.payments for select to authenticated
  using (reported_by = (select auth.uid())
         or (child_id is not null and (select private.guardian_can(child_id, 'finance'))));
create policy allocations_read on public.payment_allocations for select to authenticated
  using (exists (select 1 from public.payments p where p.id = payment_id));

-- Communication
create policy ann_staff on public.announcements for select to authenticated using ((select private.is_org_member(organization_id)));
create policy ann_manage on public.announcements for all to authenticated
  using ((select private.has_perm(organization_id, 'announcement.manage', branch_id)))
  with check ((select private.has_perm(organization_id, 'announcement.manage', branch_id)));
create policy ann_guardian on public.announcements for select to authenticated
  using (status = 'published' and exists (
    select 1 from public.children ch
    join public.enrollments e on e.child_id = ch.id and e.status = 'active'
    where ch.organization_id = announcements.organization_id
      and (announcements.branch_id is null or ch.branch_id = announcements.branch_id)
      and (announcements.classroom_id is null or e.classroom_id = announcements.classroom_id)
      and (select private.guardian_can(ch.id, 'view'))));
create policy ann_receipts_self on public.announcement_receipts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- participant check is a definer helper: a policy on conversation_participants that queried
-- conversation_participants directly would recurse infinitely.
create or replace function private.is_participant(p_conv uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.conversation_participants p
                 where p.conversation_id = p_conv and p.user_id = (select auth.uid()))
$$;
create policy conv_participant on public.conversations for select to authenticated
  using ((select private.is_participant(id)));
create policy conv_parts_read on public.conversation_participants for select to authenticated
  using ((select private.is_participant(conversation_id)));
create policy messages_read on public.messages for select to authenticated
  using ((select private.is_participant(conversation_id)));
create policy messages_send on public.messages for insert to authenticated
  with check (sender_id = (select auth.uid()) and (select private.is_participant(conversation_id)));

create policy notif_self_read on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy notif_self_mark on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;
create policy notif_prefs_self on public.notification_preferences for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- notification_outbox: no client policies (dispatcher uses service role)

-- Reviews
create policy reviews_public on public.reviews for select to anon, authenticated using (status = 'published');
create policy reviews_author on public.reviews for select to authenticated using (author_user_id = (select auth.uid()));
create policy reviews_org on public.reviews for select to authenticated using ((select private.has_perm(organization_id, 'review.read')));
create policy reviews_admin on public.reviews for select to authenticated using ((select private.is_platform_admin(array['super_admin','moderator']::public.platform_role[])));
-- submit_review(), respond_to_review(), moderate_review() are RPCs.

create policy reports_insert on public.content_reports for insert to authenticated with check (reporter_id = (select auth.uid()));
create policy reports_admin on public.content_reports for select to authenticated using ((select private.is_platform_admin()));

create policy verif_org on public.verification_requests for select to authenticated
  using ((select private.has_perm(organization_id, 'org.settings.manage')) or (select private.is_platform_admin()));

create policy plans_read on public.plans for select to anon, authenticated using (is_public);
create policy subs_org on public.organization_subscriptions for select to authenticated
  using ((select private.has_perm(organization_id, 'org.billing.read')) or (select private.is_platform_admin()));

create policy tickets_own on public.support_tickets for select to authenticated
  using (opened_by = (select auth.uid()) or (select private.is_platform_admin(array['super_admin','support']::public.platform_role[])));
create policy tickets_create on public.support_tickets for insert to authenticated with check (opened_by = (select auth.uid()));

create policy audit_org on public.audit_log for select to authenticated
  using ((organization_id is not null and (select private.has_perm(organization_id, 'audit.read')))
         or (select private.is_platform_admin(array['super_admin']::public.platform_role[])));
-- no insert/update/delete policies: audit rows are written only by triggers (definer)

-- -----------------------------------------------------------------------------
-- 13. Triggers: updated_at, profiles, audit
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['profiles','organizations','branches','organization_members','listings','inquiries',
                           'visit_requests','children','guardians','enrollments','invoices','support_tickets',
                           'daily_reports','attendance_records'] loop
    execute format('create trigger touch before update on public.%I for each row execute function private.touch_updated_at()', t);
  end loop;
end $$;

create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, phone, email, full_name, locale)
  values (new.id, new.phone, new.email, new.raw_user_meta_data->>'full_name',
          coalesce(nullif(new.raw_user_meta_data->>'locale',''), 'az'));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.handle_new_user();

create or replace function private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
begin
  insert into public.audit_log (actor_user_id, organization_id, action, entity_type, entity_id, before, after, request_id)
  values ((select auth.uid()),
          coalesce((v_new->>'organization_id')::uuid, (v_old->>'organization_id')::uuid),
          tg_op, tg_table_name, coalesce(v_new->>'id', v_old->>'id'),
          v_old, v_new, current_setting('request.headers', true)::jsonb->>'x-request-id');
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['organizations','organization_members','member_roles','children','child_health',
                           'child_guardians','enrollments','invoices','invoice_lines','payments',
                           'payment_allocations','fee_plans','discounts','payment_methods','reviews',
                           'platform_admins','listings'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function private.audit_row()', t);
  end loop;
end $$;

-- Finance immutability: issued invoices cannot change amounts; only status->void and paid_minor (via recompute).
create or replace function private.guard_invoice() returns trigger
language plpgsql as $$
begin
  if old.status <> 'draft' then
    if new.total_minor <> old.total_minor or new.subtotal_minor <> old.subtotal_minor
       or new.discount_minor <> old.discount_minor or new.child_id <> old.child_id
       or new.number is distinct from old.number or new.due_date <> old.due_date then
      raise exception using errcode = 'P0001', message = 'BH_INVOICE_IMMUTABLE';
    end if;
    if old.status = 'void' and new.status <> 'void' then
      raise exception using errcode = 'P0001', message = 'BH_INVOICE_VOID_FINAL';
    end if;
  end if;
  return new;
end $$;
create trigger guard_invoice before update on public.invoices for each row execute function private.guard_invoice();

create or replace function private.block_delete() returns trigger
language plpgsql as $$ begin raise exception using errcode = 'P0001', message = 'BH_DELETE_FORBIDDEN'; end $$;
create or replace function private.block_issued_invoice_delete() returns trigger
language plpgsql as $$ begin
  if old.status <> 'draft' then raise exception using errcode = 'P0001', message = 'BH_DELETE_FORBIDDEN'; end if;
  return old;
end $$;
create trigger no_delete before delete on public.invoices for each row execute function private.block_issued_invoice_delete();
do $$
declare t text;
begin
  foreach t in array array['payments','payment_allocations','audit_log'] loop
    execute format('create trigger no_delete before delete on public.%I for each row execute function private.block_delete()', t);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 14. Finance RPCs (reference implementations of the critical invariants)
-- -----------------------------------------------------------------------------
create or replace function private.next_number(p_org uuid, p_kind text, p_prefix text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_year int := extract(year from now() at time zone 'Asia/Baku'); v_n int;
begin
  insert into public.org_counters (organization_id, kind, year) values (p_org, p_kind, v_year)
  on conflict do nothing;
  update public.org_counters set next_value = next_value + 1
   where organization_id = p_org and kind = p_kind and year = v_year
  returning next_value - 1 into v_n;               -- row lock serialises concurrent issuers
  return p_prefix || '-' || v_year || '-' || lpad(v_n::text, 6, '0');
end $$;

create or replace function private.recompute_invoice_paid(p_invoice uuid)
returns void language sql security definer set search_path = '' as $$
  update public.invoices i
     set paid_minor = coalesce((
           select sum(a.amount_minor) from public.payment_allocations a
           join public.payments p on p.id = a.payment_id
           where a.invoice_id = i.id and p.status = 'confirmed'), 0)
   where i.id = p_invoice;
$$;

create or replace function public.issue_invoice(p_invoice uuid)
returns public.invoices language plpgsql security definer set search_path = '' as $$
declare v public.invoices;
begin
  select * into v from public.invoices where id = p_invoice for update;
  if not found then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  if not private.has_perm(v.organization_id, 'finance.invoice.issue', v.branch_id) then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  if v.status <> 'draft' then raise exception using errcode = 'P0001', message = 'BH_INVOICE_ALREADY_ISSUED'; end if;

  update public.invoices set
    subtotal_minor = coalesce((select sum(amount_minor) from public.invoice_lines where invoice_id = v.id and amount_minor > 0), 0),
    discount_minor = coalesce((select -sum(amount_minor) from public.invoice_lines where invoice_id = v.id and amount_minor < 0), 0),
    total_minor    = greatest(coalesce((select sum(amount_minor) from public.invoice_lines where invoice_id = v.id), 0), 0)
  where id = v.id;

  update public.invoices set
    status = 'issued',
    number = private.next_number(v.organization_id, 'invoice', 'INV'),
    issue_date = coalesce(v.issue_date, (now() at time zone 'Asia/Baku')::date),
    due_date = coalesce(v.due_date, (now() at time zone 'Asia/Baku')::date + 10),
    issued_by = (select auth.uid()), issued_at = now()
  where id = v.id
  returning * into v;
  -- outbox: invoice.issued for guardians with can_view_finance (omitted for brevity)
  return v;
end $$;

-- Staff records a payment. Confirmed immediately only if caller may confirm.
create or replace function public.record_payment(
  p_org uuid, p_branch uuid, p_child uuid, p_payer_guardian uuid, p_method uuid,
  p_amount_minor bigint, p_paid_on date, p_reference text, p_allocations jsonb  -- [{"invoice_id":"…","amount_minor":1000}]
) returns public.payments language plpgsql security definer set search_path = '' as $$
declare
  v_pay public.payments;
  v_can_confirm boolean := private.has_perm(p_org, 'finance.payment.confirm', p_branch);
  v_kind public.payment_method_kind;
  a record;
  v_total bigint := 0;
begin
  if not private.has_perm(p_org, 'finance.payment.record', p_branch) then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  select kind into v_kind from public.payment_methods where id = p_method and organization_id = p_org and is_active;
  if v_kind is null then raise exception using errcode = 'P0001', message = 'BH_PAYMENT_METHOD_INVALID'; end if;

  insert into public.payments (organization_id, branch_id, child_id, payer_guardian_id, method_id, method_kind,
                               amount_minor, paid_on, external_reference, reported_by, status,
                               confirmed_by, confirmed_at, confirmed_via, receipt_number)
  values (p_org, p_branch, p_child, p_payer_guardian, p_method, v_kind, p_amount_minor, p_paid_on, p_reference,
          (select auth.uid()),
          case when v_can_confirm then 'confirmed'::public.payment_status else 'pending_confirmation' end,
          case when v_can_confirm then (select auth.uid()) end,
          case when v_can_confirm then now() end,
          case when v_can_confirm then 'staff' end,
          case when v_can_confirm then private.next_number(p_org, 'receipt', 'RCP') end)
  returning * into v_pay;

  for a in select (x->>'invoice_id')::uuid as invoice_id, (x->>'amount_minor')::bigint as amount
           from jsonb_array_elements(coalesce(p_allocations, '[]'::jsonb)) x loop
    perform 1 from public.invoices
      where id = a.invoice_id and organization_id = p_org and status = 'issued'
        and (total_minor - paid_minor) >= a.amount
      for update;
    if not found then raise exception using errcode = 'P0001', message = 'BH_ALLOCATION_EXCEEDS_BALANCE'; end if;
    v_total := v_total + a.amount;
    if v_total > p_amount_minor then raise exception using errcode = 'P0001', message = 'BH_ALLOCATION_EXCEEDS_PAYMENT'; end if;
    insert into public.payment_allocations (payment_id, invoice_id, organization_id, amount_minor)
    values (v_pay.id, a.invoice_id, p_org, a.amount);
    perform private.recompute_invoice_paid(a.invoice_id);   -- no-op effect unless confirmed
  end loop;
  -- unallocated remainder = guardian credit (computed in v_guardian_balances view)
  return v_pay;
end $$;

create or replace function public.confirm_payment(p_payment uuid)
returns public.payments language plpgsql security definer set search_path = '' as $$
declare v public.payments; a record;
begin
  select * into v from public.payments where id = p_payment for update;
  if not found then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  if not private.has_perm(v.organization_id, 'finance.payment.confirm', v.branch_id) then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  if v.status <> 'pending_confirmation' then raise exception using errcode = 'P0001', message = 'BH_PAYMENT_NOT_PENDING'; end if;
  -- re-validate balances under lock (another payment may have been confirmed meanwhile)
  for a in select * from public.payment_allocations where payment_id = v.id loop
    perform 1 from public.invoices where id = a.invoice_id and status = 'issued'
      and (total_minor - paid_minor) >= a.amount_minor for update;
    if not found then raise exception using errcode = 'P0001', message = 'BH_ALLOCATION_EXCEEDS_BALANCE'; end if;
  end loop;
  update public.payments set status = 'confirmed', confirmed_by = (select auth.uid()), confirmed_at = now(),
         confirmed_via = 'staff', receipt_number = private.next_number(v.organization_id, 'receipt', 'RCP')
   where id = v.id returning * into v;
  perform private.recompute_invoice_paid(a2.invoice_id) from public.payment_allocations a2 where a2.payment_id = v.id;
  return v;
end $$;

create or replace function public.void_payment(p_payment uuid, p_reason text)
returns public.payments language plpgsql security definer set search_path = '' as $$
declare v public.payments;
begin
  if coalesce(length(trim(p_reason)), 0) < 5 then raise exception using errcode = 'P0001', message = 'BH_REASON_REQUIRED'; end if;
  select * into v from public.payments where id = p_payment for update;
  if not found then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  if not private.has_perm(v.organization_id, 'finance.payment.void', v.branch_id) then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  if coalesce((select auth.jwt()->>'aal'), 'aal1') <> 'aal2' then
    raise exception using errcode = 'P0001', message = 'BH_MFA_REQUIRED';
  end if;
  if v.status <> 'confirmed' then raise exception using errcode = 'P0001', message = 'BH_PAYMENT_NOT_CONFIRMED'; end if;
  update public.payments set status = 'voided', voided_by = (select auth.uid()), voided_at = now(), void_reason = p_reason
   where id = v.id returning * into v;
  perform private.recompute_invoice_paid(a.invoice_id) from public.payment_allocations a where a.payment_id = v.id;
  return v;
end $$;

revoke execute on function public.issue_invoice(uuid), public.record_payment(uuid,uuid,uuid,uuid,uuid,bigint,date,text,jsonb),
  public.confirm_payment(uuid), public.void_payment(uuid,text) from public, anon;
grant execute on function public.issue_invoice(uuid), public.record_payment(uuid,uuid,uuid,uuid,uuid,bigint,date,text,jsonb),
  public.confirm_payment(uuid), public.void_payment(uuid,text) to authenticated;

-- Derived (never stored) overdue state, evaluated in the branch timezone.
create or replace view public.v_invoice_status with (security_invoker = true) as
select i.id, i.organization_id, i.branch_id, i.child_id, i.number, i.total_minor, i.paid_minor, i.balance_minor, i.due_date,
       case
         when i.status = 'void'  then 'void'
         when i.status = 'draft' then 'draft'
         when i.paid_minor >= i.total_minor then 'paid'
         when i.due_date < (now() at time zone b.timezone)::date then 'overdue'
         when i.paid_minor > 0 then 'partially_paid'
         else 'open'
       end as display_status
from public.invoices i join public.branches b on b.id = i.branch_id;

-- Function privileges: only the authorization helpers are callable by API roles.
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_platform_admin(public.platform_role[]), private.is_org_member(uuid),
  private.has_perm(uuid, text, uuid), private.has_classroom_perm(uuid, text), private.has_child_perm(uuid, text),
  private.guardian_can(uuid, text), private.is_participant(uuid), private.has_az(jsonb)
  to authenticated, anon;

-- -----------------------------------------------------------------------------
-- 15. Seed: roles & permissions (system data, not demo data)
-- -----------------------------------------------------------------------------
insert into public.roles (key, classroom_scoped, label) values
 ('owner',          false, '{"az":"Sahib","ru":"Владелец","en":"Owner"}'),
 ('admin',          false, '{"az":"Administrator","ru":"Администратор","en":"Administrator"}'),
 ('branch_manager', false, '{"az":"Filial müdiri","ru":"Руководитель филиала","en":"Branch manager"}'),
 ('admissions',     false, '{"az":"Qəbul məsulu","ru":"Приём","en":"Admissions"}'),
 ('accountant',     false, '{"az":"Mühasib","ru":"Бухгалтер","en":"Accountant"}'),
 ('teacher',        true,  '{"az":"Müəllim","ru":"Воспитатель","en":"Teacher"}'),
 ('assistant',      true,  '{"az":"Köməkçi müəllim","ru":"Помощник воспитателя","en":"Assistant"}');

insert into public.permissions (key, description) values
 ('org.settings.manage','Edit organization profile & settings'),
 ('org.branches.manage','Create/edit branches'),
 ('org.billing.read','View Presora subscription'),
 ('staff.read','View staff list'), ('staff.manage','Invite/suspend staff, assign roles'),
 ('listing.read','View listing editor'), ('listing.manage','Edit listing & media, submit for review'),
 ('enrollment.read','View enquiries/visits/waitlist'), ('enrollment.manage','Manage enquiries, visits, enrol children'),
 ('classroom.manage','Manage age groups, classrooms, assignments'),
 ('child.read','View child records'), ('child.manage','Create/edit child records'),
 ('child.health.read','View health & allergy data'), ('child.health.manage','Edit health & allergy data'),
 ('guardian.read','View guardians'), ('guardian.manage','Manage guardians & pickup authorisations'),
 ('attendance.read','View attendance'), ('attendance.write','Take attendance'),
 ('daily_report.read','View daily reports'), ('daily_report.write','Write & publish daily reports'),
 ('menu.manage','Manage menus'),
 ('lesson.read','View lesson plans'), ('lesson.write','Write lesson plans'),
 ('development.read','View development records'), ('development.write','Write observations'),
 ('finance.read','View invoices & payments'), ('finance.settings.manage','Fee plans, discounts, methods, policies'),
 ('finance.invoice.manage','Create/edit draft invoices'), ('finance.invoice.issue','Issue invoices'),
 ('finance.invoice.void','Void invoices'),
 ('finance.payment.record','Record payments'), ('finance.payment.confirm','Confirm/reject payments'),
 ('finance.payment.void','Void confirmed payments'),
 ('announcement.manage','Publish announcements'), ('message.staff','Message guardians'),
 ('review.read','View reviews'), ('review.respond','Respond to reviews'),
 ('analytics.read','View analytics'), ('data.export','Export data'), ('audit.read','View audit log');

-- owner & admin: everything (admin cannot manage owners — enforced in assign_role RPC)
insert into public.role_permissions (role, permission) select 'owner', key from public.permissions;
insert into public.role_permissions (role, permission) select 'admin', key from public.permissions where key <> 'org.billing.read';
insert into public.role_permissions (role, permission) select 'branch_manager', key from public.permissions
  where key in ('staff.read','listing.read','listing.manage','enrollment.read','enrollment.manage','classroom.manage',
                'child.read','child.manage','child.health.read','child.health.manage','guardian.read','guardian.manage',
                'attendance.read','attendance.write','daily_report.read','daily_report.write','menu.manage',
                'lesson.read','lesson.write','development.read','development.write','finance.read',
                'finance.payment.record','announcement.manage','message.staff','review.read','review.respond',
                'analytics.read','data.export');
insert into public.role_permissions (role, permission) select 'admissions', key from public.permissions
  where key in ('listing.read','enrollment.read','enrollment.manage','child.read','child.manage','guardian.read',
                'guardian.manage','message.staff','review.read');
insert into public.role_permissions (role, permission) select 'accountant', key from public.permissions
  where key in ('child.read','guardian.read','finance.read','finance.settings.manage','finance.invoice.manage',
                'finance.invoice.issue','finance.invoice.void','finance.payment.record','finance.payment.confirm',
                'finance.payment.void','analytics.read','data.export');
insert into public.role_permissions (role, permission) select 'teacher', key from public.permissions
  where key in ('child.read','child.health.read','guardian.read','attendance.read','attendance.write',
                'daily_report.read','daily_report.write','lesson.read','lesson.write','development.read',
                'development.write','message.staff');
insert into public.role_permissions (role, permission) select 'assistant', key from public.permissions
  where key in ('child.read','child.health.read','guardian.read','attendance.read','attendance.write',
                'daily_report.read','daily_report.write','lesson.read');
