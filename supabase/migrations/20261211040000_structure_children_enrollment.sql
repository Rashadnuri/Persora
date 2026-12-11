-- Presora migration 0400_structure_children_enrollment — split verbatim from the approved design baseline (docs/sql/schema.sql v0.1, lines 350-506).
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
