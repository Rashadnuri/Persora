-- Presora migration 0500_daily_operations — split verbatim from the approved design baseline (docs/sql/schema.sql v0.1, lines 507-604).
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
