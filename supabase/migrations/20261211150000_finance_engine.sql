-- =============================================================================
-- Presora 1500 — accounting-oriented payment record engine (no money is collected).
-- Rules
--   * Money is bigint minor units (qəpik); currency per org, default AZN. No floats anywhere:
--     percentages are basis points, rounding is half-up in integer arithmetic.
--   * Issued invoices and their lines are immutable; corrections are new documents
--     (void + reissue, adjustment invoice, late-fee invoice).
--   * Payments are records: they count towards a balance only once CONFIRMED by staff.
--     Allocations are append-only; a voided/rejected payment's allocations stop counting.
--   * Overpayment = confirmed amount not yet allocated = credit, applied later by staff.
--   * Every mutation is audited (row triggers + domain verbs).
-- =============================================================================

alter table public.discounts add column auto_apply boolean not null default false;
alter table public.discounts add constraint auto_apply_only_sibling check (not auto_apply or reason_code = 'sibling');
create unique index one_auto_sibling_discount on public.discounts (organization_id)
  where auto_apply and is_active and deleted_at is null;

-- Allocations become append-only history: several rows per payment/invoice pair are allowed.
alter table public.payment_allocations drop constraint payment_allocations_payment_id_invoice_id_key;
alter table public.payment_allocations add column created_by uuid references public.profiles(id);
create index on public.payment_allocations (payment_id);

-- -----------------------------------------------------------------------------
-- Integer money helpers
-- -----------------------------------------------------------------------------
-- round_half_up(a * bps / 10000) for non-negative a, in integers only.
create or replace function private.bps_of(p_amount bigint, p_bps bigint) returns bigint
language sql immutable strict as $$ select (p_amount * p_bps + 5000) / 10000 $$;

-- quantity (numeric(10,2)) x unit price -> minor units, half away from zero, exact decimal arithmetic.
create or replace function private.line_amount(p_quantity numeric, p_unit bigint) returns bigint
language sql immutable strict as $$ select round(p_quantity * p_unit, 0)::bigint $$;

-- -----------------------------------------------------------------------------
-- Guards (defence in depth: clients have no write policies on these tables anyway)
-- -----------------------------------------------------------------------------
create or replace function private.guard_invoice_lines() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_status public.invoice_status;
begin
  select status into v_status from public.invoices where id = coalesce(new.invoice_id, old.invoice_id);
  if v_status is distinct from 'draft' then
    raise exception using errcode = 'P0001', message = 'BH_INVOICE_IMMUTABLE';
  end if;
  if tg_op <> 'DELETE' then
    if new.kind = 'discount' and new.amount_minor >= 0 then
      raise exception using errcode = 'P0001', message = 'BH_DISCOUNT_MUST_BE_NEGATIVE';
    end if;
    if new.kind in ('tuition','fee','late_fee') and new.amount_minor <= 0 then
      raise exception using errcode = 'P0001', message = 'BH_AMOUNT_MUST_BE_POSITIVE';
    end if;
    if new.amount_minor <> private.line_amount(new.quantity, new.unit_amount_minor) then
      raise exception using errcode = 'P0001', message = 'BH_LINE_AMOUNT_MISMATCH';
    end if;
  end if;
  return coalesce(new, old);
end $$;
create trigger guard_lines before insert or update or delete on public.invoice_lines
  for each row execute function private.guard_invoice_lines();

create or replace function private.guard_payment() returns trigger
language plpgsql as $$
begin
  if (new.amount_minor, new.currency, new.method_id, new.method_kind, new.paid_on, new.payer_guardian_id,
      new.child_id, new.organization_id, new.branch_id, new.reported_by, new.created_at)
     is distinct from
     (old.amount_minor, old.currency, old.method_id, old.method_kind, old.paid_on, old.payer_guardian_id,
      old.child_id, old.organization_id, old.branch_id, old.reported_by, old.created_at) then
    raise exception using errcode = 'P0001', message = 'BH_PAYMENT_IMMUTABLE';
  end if;
  if old.receipt_number is not null and new.receipt_number is distinct from old.receipt_number then
    raise exception using errcode = 'P0001', message = 'BH_PAYMENT_IMMUTABLE';
  end if;
  if new.status is distinct from old.status and not (
       (old.status = 'pending_confirmation' and new.status in ('confirmed','rejected'))
    or (old.status = 'confirmed' and new.status = 'voided')) then
    raise exception using errcode = 'P0001', message = 'BH_PAYMENT_TRANSITION_INVALID';
  end if;
  return new;
end $$;
create trigger guard_payment before update on public.payments for each row execute function private.guard_payment();

create or replace function private.guard_allocation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p public.payments; i public.invoices;
begin
  if tg_op = 'UPDATE' then raise exception using errcode = 'P0001', message = 'BH_ALLOCATION_IMMUTABLE'; end if;
  select * into p from public.payments where id = new.payment_id;
  select * into i from public.invoices where id = new.invoice_id;
  if p.organization_id <> i.organization_id or p.currency <> i.currency then
    raise exception using errcode = 'P0001', message = 'BH_ALLOCATION_MISMATCH';
  end if;
  -- a payment may settle another child's invoice only if the payer is a guardian of that child (siblings)
  if p.child_id is not null and p.child_id <> i.child_id and not exists (
       select 1 from public.child_guardians cg where cg.child_id = i.child_id and cg.guardian_id = p.payer_guardian_id) then
    raise exception using errcode = 'P0001', message = 'BH_ALLOCATION_MISMATCH';
  end if;
  if (select coalesce(sum(amount_minor), 0) from public.payment_allocations where payment_id = p.id) + new.amount_minor
     > p.amount_minor then
    raise exception using errcode = 'P0001', message = 'BH_ALLOCATION_EXCEEDS_PAYMENT';
  end if;
  return new;
end $$;
create trigger guard_allocation before insert or update on public.payment_allocations
  for each row execute function private.guard_allocation();

-- -----------------------------------------------------------------------------
-- Draft invoices and one-time fees
-- -----------------------------------------------------------------------------
create or replace function public.create_draft_invoice(p_child uuid, p_period_start date default null,
                                                       p_period_end date default null, p_due_date date default null,
                                                       p_notes text default null)
returns public.invoices language plpgsql security definer set search_path = '' as $$
declare ch public.children; v public.invoices; v_currency char(3);
begin
  select * into ch from public.children where id = p_child and deleted_at is null;
  if not found then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  if not private.has_perm(ch.organization_id, 'finance.invoice.manage', ch.branch_id) then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  select currency into v_currency from public.organizations where id = ch.organization_id;
  insert into public.invoices (organization_id, branch_id, child_id, bill_to_guardian_id, period_start, period_end,
                               due_date, currency, notes)
  values (ch.organization_id, ch.branch_id, ch.id,
          (select cg.guardian_id from public.child_guardians cg where cg.child_id = ch.id and cg.is_primary and cg.is_active),
          p_period_start, p_period_end, p_due_date, v_currency, p_notes)
  returning * into v;
  return v;
end $$;

create or replace function public.add_invoice_line(p_invoice uuid, p_kind public.invoice_line_kind, p_description text,
                                                   p_quantity numeric, p_unit_amount_minor bigint,
                                                   p_fee_plan uuid default null, p_discount uuid default null)
returns public.invoice_lines language plpgsql security definer set search_path = '' as $$
declare i public.invoices; l public.invoice_lines;
begin
  select * into i from public.invoices where id = p_invoice for update;
  if not found then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  if not private.has_perm(i.organization_id, 'finance.invoice.manage', i.branch_id) then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  insert into public.invoice_lines (invoice_id, organization_id, kind, description, quantity, unit_amount_minor,
                                    amount_minor, fee_plan_id, discount_id,
                                    sort)
  values (i.id, i.organization_id, p_kind, p_description, p_quantity, p_unit_amount_minor,
          private.line_amount(p_quantity, p_unit_amount_minor), p_fee_plan, p_discount,
          (select coalesce(max(sort), 0) + 1 from public.invoice_lines where invoice_id = i.id))
  returning * into l;
  return l;
end $$;

create or replace function public.remove_invoice_line(p_line uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare i public.invoices;
begin
  select inv.* into i from public.invoices inv join public.invoice_lines l on l.invoice_id = inv.id where l.id = p_line;
  if not found then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  if not private.has_perm(i.organization_id, 'finance.invoice.manage', i.branch_id) then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  delete from public.invoice_lines where id = p_line;
end $$;

create or replace function public.discard_draft_invoice(p_invoice uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare i public.invoices;
begin
  select * into i from public.invoices where id = p_invoice for update;
  if not found then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  if not private.has_perm(i.organization_id, 'finance.invoice.manage', i.branch_id) then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  if i.status <> 'draft' then raise exception using errcode = 'P0001', message = 'BH_INVOICE_IMMUTABLE'; end if;
  delete from public.invoice_lines where invoice_id = i.id;
  delete from public.invoices where id = i.id;
  perform private.audit(i.organization_id, 'invoice.discard', 'invoices', i.id::text, null);
end $$;

create or replace function public.void_invoice(p_invoice uuid, p_reason text)
returns public.invoices language plpgsql security definer set search_path = '' as $$
declare i public.invoices;
begin
  if coalesce(length(trim(p_reason)), 0) < 5 then raise exception using errcode = 'P0001', message = 'BH_REASON_REQUIRED'; end if;
  select * into i from public.invoices where id = p_invoice for update;
  if not found then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  if not private.has_perm(i.organization_id, 'finance.invoice.void', i.branch_id) then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  if i.status <> 'issued' then raise exception using errcode = 'P0001', message = 'BH_INVOICE_NOT_ISSUED'; end if;
  if exists (select 1 from public.payment_allocations a join public.payments p on p.id = a.payment_id
             where a.invoice_id = i.id and p.status in ('confirmed','pending_confirmation')) then
    raise exception using errcode = 'P0001', message = 'BH_INVOICE_HAS_PAYMENTS';
  end if;
  update public.invoices set status = 'void', voided_by = (select auth.uid()), voided_at = now(), void_reason = p_reason
   where id = i.id returning * into i;
  return i;
end $$;

-- -----------------------------------------------------------------------------
-- Recurring tuition: monthly invoices from enrollments + fee plans
-- -----------------------------------------------------------------------------
-- Sibling rule: among children of the organization with an active enrollment in the period who share an
-- active guardian, the eldest pays full tuition; each younger sibling receives the organization's
-- auto-apply sibling discount, unless a sibling discount is already attached to the enrollment explicitly.
create or replace function private.has_older_enrolled_sibling(p_child uuid, p_period_start date, p_period_end date)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.child_guardians a
    join public.child_guardians b on b.guardian_id = a.guardian_id and b.child_id <> a.child_id and b.is_active
    join public.children me  on me.id = a.child_id
    join public.children sib on sib.id = b.child_id and sib.organization_id = me.organization_id and sib.deleted_at is null
    join public.enrollments e on e.child_id = sib.id and e.status in ('active','paused')
     and e.starts_on <= p_period_end and (e.ends_on is null or e.ends_on >= p_period_start)
    where a.child_id = p_child and a.is_active
      and (sib.birth_date < me.birth_date or (sib.birth_date = me.birth_date and sib.id < me.id)))
$$;

create or replace function public.generate_monthly_invoices(p_org uuid, p_period date, p_branch uuid default null,
                                                            p_issue boolean default false)
returns table (created int, issued int)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_start date := date_trunc('month', p_period)::date;
  v_end   date := (date_trunc('month', p_period) + interval '1 month - 1 day')::date;
  v_currency char(3);
  e record; d record; inv public.invoices; v_created int := 0; v_issued int := 0; v_disc bigint; v_has_sibling boolean;
  v_sibling public.discounts;
begin
  if not private.has_perm(p_org, 'finance.invoice.manage', p_branch) then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  if p_issue and not private.has_perm(p_org, 'finance.invoice.issue', p_branch) then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  select currency into v_currency from public.organizations where id = p_org;
  select * into v_sibling from public.discounts
   where organization_id = p_org and auto_apply and is_active and deleted_at is null
     and (valid_from is null or valid_from <= v_end) and (valid_to is null or valid_to >= v_start);

  for e in
    select en.*, fp.amount_minor as plan_amount, fp.name->>'az' as plan_name, fp.due_day, fp.currency as plan_currency
    from public.enrollments en
    join public.fee_plans fp on fp.id = en.fee_plan_id and fp.frequency = 'monthly' and fp.is_active and fp.deleted_at is null
    join public.children ch on ch.id = en.child_id and ch.deleted_at is null
    where en.organization_id = p_org and en.status in ('active','paused')
      and (p_branch is null or en.branch_id = p_branch)
      and en.starts_on <= v_end and (en.ends_on is null or en.ends_on >= v_start)
    order by en.id
  loop
    if e.plan_currency <> v_currency then
      raise exception using errcode = 'P0001', message = 'BH_CURRENCY_MISMATCH';
    end if;
    insert into public.invoices (organization_id, branch_id, child_id, enrollment_id, bill_to_guardian_id, period_start,
                                 period_end, due_date, currency, generation_key)
    values (p_org, e.branch_id, e.child_id, e.id,
            (select cg.guardian_id from public.child_guardians cg where cg.child_id = e.child_id and cg.is_primary and cg.is_active),
            v_start, v_end, v_start + coalesce(e.due_day, 10) - 1, v_currency,
            'enr:' || e.id || ':' || to_char(v_start, 'YYYY-MM'))
    on conflict (organization_id, generation_key) do nothing
    returning * into inv;
    continue when inv.id is null;        -- already generated for this period: idempotent re-run
    v_created := v_created + 1;

    insert into public.invoice_lines (invoice_id, organization_id, kind, description, quantity, unit_amount_minor,
                                      amount_minor, fee_plan_id, sort)
    values (inv.id, p_org, 'tuition', coalesce(e.plan_name, 'Tuition') || ' — ' || to_char(v_start, 'YYYY-MM'),
            1, e.plan_amount, e.plan_amount, e.fee_plan_id, 1);

    v_has_sibling := false;
    for d in
      select ds.* from public.enrollment_discounts ed join public.discounts ds on ds.id = ed.discount_id
      where ed.enrollment_id = e.id and ds.is_active and ds.deleted_at is null
        and (ds.valid_from is null or ds.valid_from <= v_end) and (ds.valid_to is null or ds.valid_to >= v_start)
      order by ds.id
    loop
      v_has_sibling := v_has_sibling or d.reason_code = 'sibling';
      v_disc := least(e.plan_amount, case when d.kind = 'percent' then private.bps_of(e.plan_amount, d.value) else d.value end);
      if v_disc > 0 then
        insert into public.invoice_lines (invoice_id, organization_id, kind, description, quantity, unit_amount_minor,
                                          amount_minor, discount_id, sort)
        values (inv.id, p_org, 'discount', d.name->>'az', 1, -v_disc, -v_disc, d.id, 2);
      end if;
    end loop;

    if v_sibling.id is not null and not v_has_sibling
       and private.has_older_enrolled_sibling(e.child_id, v_start, v_end) then
      v_disc := least(e.plan_amount, case when v_sibling.kind = 'percent' then private.bps_of(e.plan_amount, v_sibling.value)
                                          else v_sibling.value end);
      insert into public.invoice_lines (invoice_id, organization_id, kind, description, quantity, unit_amount_minor,
                                        amount_minor, discount_id, sort)
      values (inv.id, p_org, 'discount', v_sibling.name->>'az', 1, -v_disc, -v_disc, v_sibling.id, 3);
    end if;

    if p_issue then
      perform public.issue_invoice(inv.id);
      v_issued := v_issued + 1;
    end if;
  end loop;
  perform private.audit(p_org, 'invoice.generate_monthly', 'organizations', p_org::text,
                        jsonb_build_object('period', to_char(v_start, 'YYYY-MM'), 'branch', p_branch,
                                           'created', v_created, 'issued', v_issued));
  return query select v_created, v_issued;
end $$;

-- -----------------------------------------------------------------------------
-- Late payment records: a separate late-fee invoice per overdue invoice (original stays immutable)
-- -----------------------------------------------------------------------------
create or replace function public.apply_late_fees(p_org uuid, p_as_of date)
returns int language plpgsql security definer set search_path = '' as $$
declare r record; inv public.invoices; v_fee bigint; v_n int := 0;
begin
  if not private.has_perm(p_org, 'finance.invoice.issue') then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  for r in
    select i.*, fp.late_fee_policy, fp.grace_days
    from public.invoices i
    join public.enrollments en on en.id = i.enrollment_id
    join public.fee_plans fp on fp.id = en.fee_plan_id
    where i.organization_id = p_org and i.status = 'issued' and i.balance_minor > 0
      and i.due_date + fp.grace_days < p_as_of
      and fp.late_fee_policy->>'type' in ('fixed','percent')
      and (i.generation_key is null or i.generation_key not like 'late:%')   -- never a late fee on a late fee
    order by i.id
  loop
    v_fee := case r.late_fee_policy->>'type'
               when 'fixed'   then (r.late_fee_policy->>'amount_minor')::bigint
               when 'percent' then private.bps_of(r.balance_minor, (r.late_fee_policy->>'bps')::bigint) end;
    continue when coalesce(v_fee, 0) <= 0;
    insert into public.invoices (organization_id, branch_id, child_id, bill_to_guardian_id,
                                 due_date, currency, generation_key, notes)
    values (r.organization_id, r.branch_id, r.child_id, r.bill_to_guardian_id,
            p_as_of + 10, r.currency, 'late:' || r.id,
            'Late payment of ' || r.number || ' (due ' || r.due_date || ', ' || (p_as_of - r.due_date) || ' days overdue on ' || p_as_of || ')')
    on conflict (organization_id, generation_key) do nothing
    returning * into inv;
    continue when inv.id is null;
    insert into public.invoice_lines (invoice_id, organization_id, kind, description, quantity, unit_amount_minor, amount_minor, sort)
    values (inv.id, r.organization_id, 'late_fee', 'Late fee for ' || r.number, 1, v_fee, v_fee, 1);
    perform public.issue_invoice(inv.id);
    v_n := v_n + 1;
  end loop;
  perform private.audit(p_org, 'invoice.late_fees', 'organizations', p_org::text,
                        jsonb_build_object('as_of', p_as_of, 'created', v_n));
  return v_n;
end $$;

-- -----------------------------------------------------------------------------
-- Payments: guardian report, rejection, credit application
-- -----------------------------------------------------------------------------
-- A guardian reports a payment they made to the kindergarten. It is a claim until staff confirm it.
create or replace function public.report_payment(p_child uuid, p_method uuid, p_amount_minor bigint, p_paid_on date,
                                                 p_reference text, p_invoice uuid default null)
returns public.payments language plpgsql security definer set search_path = '' as $$
declare ch public.children; v_guardian uuid; v_kind public.payment_method_kind; v public.payments; i public.invoices;
begin
  select * into ch from public.children where id = p_child and deleted_at is null;
  if not found or not private.guardian_can(p_child, 'finance') then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  if p_amount_minor <= 0 then raise exception using errcode = 'P0001', message = 'BH_AMOUNT_MUST_BE_POSITIVE'; end if;
  if p_paid_on > current_date then raise exception using errcode = 'P0001', message = 'BH_DATE_IN_FUTURE'; end if;
  select g.id into v_guardian from public.guardians g join public.child_guardians cg on cg.guardian_id = g.id
   where cg.child_id = p_child and cg.is_active and g.user_id = (select auth.uid()) limit 1;
  select kind into v_kind from public.payment_methods where id = p_method and organization_id = ch.organization_id and is_active;
  if v_kind is null then raise exception using errcode = 'P0001', message = 'BH_PAYMENT_METHOD_INVALID'; end if;
  insert into public.payments (organization_id, branch_id, child_id, payer_guardian_id, method_id, method_kind, amount_minor,
                               currency, paid_on, external_reference, reported_by, reported_by_guardian)
  values (ch.organization_id, ch.branch_id, ch.id, v_guardian, p_method, v_kind, p_amount_minor,
          (select currency from public.organizations where id = ch.organization_id), p_paid_on, p_reference,
          (select auth.uid()), true)
  returning * into v;
  if p_invoice is not null then
    select * into i from public.invoices where id = p_invoice and child_id = ch.id and status = 'issued' for update;
    if not found then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
    insert into public.payment_allocations (payment_id, invoice_id, organization_id, amount_minor, created_by)
    values (v.id, i.id, i.organization_id, least(p_amount_minor, i.balance_minor), (select auth.uid()));
  end if;
  perform private.audit(ch.organization_id, 'payment.report', 'payments', v.id::text,
                        jsonb_build_object('amount_minor', p_amount_minor, 'invoice', p_invoice));
  return v;
end $$;

create or replace function public.reject_payment(p_payment uuid, p_reason text)
returns public.payments language plpgsql security definer set search_path = '' as $$
declare v public.payments;
begin
  if coalesce(length(trim(p_reason)), 0) < 5 then raise exception using errcode = 'P0001', message = 'BH_REASON_REQUIRED'; end if;
  select * into v from public.payments where id = p_payment for update;
  if not found then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  if not private.has_perm(v.organization_id, 'finance.payment.confirm', v.branch_id) then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  if v.status <> 'pending_confirmation' then raise exception using errcode = 'P0001', message = 'BH_PAYMENT_NOT_PENDING'; end if;
  update public.payments set status = 'rejected', rejected_reason = p_reason where id = v.id returning * into v;
  return v;
end $$;

-- Apply part of a confirmed payment's unallocated amount (credit) to an issued invoice.
create or replace function public.apply_payment_credit(p_payment uuid, p_invoice uuid, p_amount_minor bigint)
returns public.payment_allocations language plpgsql security definer set search_path = '' as $$
declare p public.payments; i public.invoices; v_unalloc bigint; a public.payment_allocations;
begin
  if p_amount_minor <= 0 then raise exception using errcode = 'P0001', message = 'BH_AMOUNT_MUST_BE_POSITIVE'; end if;
  select * into p from public.payments where id = p_payment for update;
  if not found then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  if not private.has_perm(p.organization_id, 'finance.payment.record', p.branch_id) then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  if p.status <> 'confirmed' then raise exception using errcode = 'P0001', message = 'BH_PAYMENT_NOT_CONFIRMED'; end if;
  select * into i from public.invoices where id = p_invoice and organization_id = p.organization_id for update;
  if not found or i.status <> 'issued' then raise exception using errcode = 'P0001', message = 'BH_INVOICE_NOT_ISSUED'; end if;
  v_unalloc := p.amount_minor - (select coalesce(sum(amount_minor), 0) from public.payment_allocations where payment_id = p.id);
  if p_amount_minor > v_unalloc then raise exception using errcode = 'P0001', message = 'BH_ALLOCATION_EXCEEDS_PAYMENT'; end if;
  if p_amount_minor > i.balance_minor then raise exception using errcode = 'P0001', message = 'BH_ALLOCATION_EXCEEDS_BALANCE'; end if;
  insert into public.payment_allocations (payment_id, invoice_id, organization_id, amount_minor, created_by)
  values (p.id, i.id, p.organization_id, p_amount_minor, (select auth.uid())) returning * into a;
  perform private.recompute_invoice_paid(i.id);
  perform private.audit(p.organization_id, 'payment.apply_credit', 'payments', p.id::text,
                        jsonb_build_object('invoice', i.id, 'amount_minor', p_amount_minor));
  return a;
end $$;

-- Re-derive paid amounts when a payment's status changes (confirm, void, reject), whatever the path.
create or replace function private.on_payment_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    perform private.recompute_invoice_paid(a.invoice_id) from public.payment_allocations a where a.payment_id = new.id;
    perform private.audit(new.organization_id, 'payment.' || new.status, 'payments', new.id::text,
                          jsonb_build_object('from', old.status, 'to', new.status, 'amount_minor', new.amount_minor,
                                             'receipt', new.receipt_number,
                                             'reason', coalesce(new.void_reason, new.rejected_reason)));
  end if;
  return new;
end $$;
create trigger payment_status_effects after update on public.payments
  for each row execute function private.on_payment_status();

-- -----------------------------------------------------------------------------
-- Read models (security_invoker: the caller's RLS applies)
-- -----------------------------------------------------------------------------
create view public.v_payment_credits with (security_invoker = true) as
select p.id as payment_id, p.organization_id, p.branch_id, p.payer_guardian_id, p.child_id, p.currency,
       p.amount_minor, coalesce(sum(a.amount_minor), 0)::bigint as allocated_minor,
       (p.amount_minor - coalesce(sum(a.amount_minor), 0))::bigint as unallocated_minor
from public.payments p
left join public.payment_allocations a on a.payment_id = p.id
where p.status = 'confirmed'
group by p.id;

-- Organization-local "today" and currency without exposing the organizations row (guardians cannot read it).
create or replace function private.org_today(p_org uuid) returns date
language sql stable security definer set search_path = '' as $$
  select (now() at time zone o.timezone)::date from public.organizations o where o.id = p_org
$$;
create or replace function private.org_currency(p_org uuid) returns char(3)
language sql stable security definer set search_path = '' as $$
  select o.currency from public.organizations o where o.id = p_org
$$;

create view public.v_child_balances with (security_invoker = true) as
select c.id as child_id, c.organization_id, c.branch_id, private.org_currency(c.organization_id) as currency,
       coalesce((select sum(i.balance_minor) from public.invoices i where i.child_id = c.id and i.status = 'issued'), 0)::bigint
         as outstanding_minor,
       coalesce((select sum(i.balance_minor) from public.invoices i
                 where i.child_id = c.id and i.status = 'issued' and i.balance_minor > 0
                   and i.due_date < private.org_today(c.organization_id)), 0)::bigint as overdue_minor,
       coalesce((select sum(pc.unallocated_minor) from public.v_payment_credits pc where pc.child_id = c.id), 0)::bigint
         as credit_minor,
       coalesce((select sum(p.amount_minor) from public.payments p where p.child_id = c.id and p.status = 'pending_confirmation'), 0)::bigint
         as pending_confirmation_minor
from public.children c;

-- Reconciliation: zero rows means the ledger is internally consistent.
create or replace function public.finance_reconciliation(p_org uuid)
returns table (check_name text, entity_type text, entity_id uuid, expected_minor bigint, actual_minor bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_perm(p_org, 'finance.read') then raise exception using errcode = '42501', message = 'BH_FORBIDDEN'; end if;
  return query
  select 'invoice_paid_matches_confirmed_allocations', 'invoice', i.id,
         coalesce((select sum(a.amount_minor) from public.payment_allocations a join public.payments p on p.id = a.payment_id
                   where a.invoice_id = i.id and p.status = 'confirmed'), 0)::bigint, i.paid_minor
  from public.invoices i where i.organization_id = p_org
    and i.paid_minor <> coalesce((select sum(a.amount_minor) from public.payment_allocations a join public.payments p on p.id = a.payment_id
                                  where a.invoice_id = i.id and p.status = 'confirmed'), 0)
  union all
  select 'issued_invoice_total_matches_lines', 'invoice', i.id,
         greatest(coalesce((select sum(l.amount_minor) from public.invoice_lines l where l.invoice_id = i.id), 0), 0)::bigint, i.total_minor
  from public.invoices i where i.organization_id = p_org and i.status <> 'draft'
    and i.total_minor <> greatest(coalesce((select sum(l.amount_minor) from public.invoice_lines l where l.invoice_id = i.id), 0), 0)
  union all
  select 'payment_not_over_allocated', 'payment', p.id, p.amount_minor,
         (select sum(a.amount_minor) from public.payment_allocations a where a.payment_id = p.id)::bigint
  from public.payments p where p.organization_id = p_org
    and (select coalesce(sum(a.amount_minor), 0) from public.payment_allocations a where a.payment_id = p.id) > p.amount_minor
  union all
  select 'confirmed_payment_has_receipt', 'payment', p.id, 1::bigint, 0::bigint
  from public.payments p where p.organization_id = p_org and p.status in ('confirmed','voided') and p.receipt_number is null
  union all
  select 'void_invoice_has_no_counted_payments', 'invoice', i.id, 0::bigint, i.paid_minor
  from public.invoices i where i.organization_id = p_org and i.status = 'void' and i.paid_minor <> 0;
end $$;

-- -----------------------------------------------------------------------------
-- Privileges
-- -----------------------------------------------------------------------------
revoke all on function private.bps_of(bigint, bigint), private.line_amount(numeric, bigint),
  private.has_older_enrolled_sibling(uuid, date, date), private.org_today(uuid), private.org_currency(uuid)
  from public, anon, authenticated;
grant execute on function private.org_today(uuid), private.org_currency(uuid) to authenticated;
revoke execute on function public.create_draft_invoice(uuid, date, date, date, text),
  public.add_invoice_line(uuid, public.invoice_line_kind, text, numeric, bigint, uuid, uuid),
  public.remove_invoice_line(uuid), public.discard_draft_invoice(uuid), public.void_invoice(uuid, text),
  public.generate_monthly_invoices(uuid, date, uuid, boolean), public.apply_late_fees(uuid, date),
  public.report_payment(uuid, uuid, bigint, date, text, uuid), public.reject_payment(uuid, text),
  public.apply_payment_credit(uuid, uuid, bigint), public.finance_reconciliation(uuid) from public, anon;
grant execute on function public.create_draft_invoice(uuid, date, date, date, text),
  public.add_invoice_line(uuid, public.invoice_line_kind, text, numeric, bigint, uuid, uuid),
  public.remove_invoice_line(uuid), public.discard_draft_invoice(uuid), public.void_invoice(uuid, text),
  public.generate_monthly_invoices(uuid, date, uuid, boolean), public.apply_late_fees(uuid, date),
  public.report_payment(uuid, uuid, bigint, date, text, uuid), public.reject_payment(uuid, text),
  public.apply_payment_credit(uuid, uuid, bigint), public.finance_reconciliation(uuid) to authenticated;
-- Finance tables: no client writes at all (also closes the draft-update policy; drafts change via RPCs).
drop policy invoices_draft_edit on public.invoices;
revoke insert, update, delete on public.invoices, public.invoice_lines, public.payments, public.payment_allocations,
  public.org_counters from anon, authenticated;
grant select on public.v_payment_credits, public.v_child_balances to authenticated;
revoke all on public.v_payment_credits, public.v_child_balances from anon;
