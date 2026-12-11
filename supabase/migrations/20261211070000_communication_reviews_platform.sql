-- Presora migration 0700_communication_reviews_platform — split verbatim from the approved design baseline (docs/sql/schema.sql v0.1, lines 752-943).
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
