-- Presora migration 0200_identity_reference_tenancy — split verbatim from the approved design baseline (docs/sql/schema.sql v0.1, lines 71-228).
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
