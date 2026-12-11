-- Presora migration 0600_finance_ledger — split verbatim from the approved design baseline (docs/sql/schema.sql v0.1, lines 605-751).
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
