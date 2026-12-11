-- Presora migration 0300_marketplace — split verbatim from the approved design baseline (docs/sql/schema.sql v0.1, lines 229-349).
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
