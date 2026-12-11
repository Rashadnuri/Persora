-- =============================================================================
-- Presora 2800 — finance hardening (production-readiness audit, 2026-12-11).
--
--  1. Idempotent payments. A form carries a one-time request key: the same submission twice
--     (double tap, network retry, a second tab) returns the first payment instead of booking it
--     twice. Unique per organization.
--  2. record_payment: the child must belong to the organization and the branch must be the
--     child's branch. The payer must be a guardian of the child. Allocations may only settle that
--     child's invoices. Amounts must be positive and the date may not be in the future.
--  3. apply_payment_credit: credit stays inside the family (same child, or a sibling the payer is
--     a guardian of).
--  4. Monthly generation: all discounts of one invoice together never exceed the tuition. Before,
--     each discount was capped separately: 70% + 50% produced a -480 line on a 400 invoice.
-- =============================================================================

alter table public.payments add column if not exists request_key uuid;
create unique index if not exists payments_request_key_uq on public.payments (organization_id, request_key)
  where request_key is not null;

drop function if exists public.record_payment(uuid, uuid, uuid, uuid, uuid, bigint, date, text, jsonb);
drop function if exists public.report_payment(uuid, uuid, bigint, date, text, uuid);

create or replace function public.record_payment(
  p_org uuid, p_branch uuid, p_child uuid, p_payer_guardian uuid, p_method uuid,
  p_amount_minor bigint, p_paid_on date, p_reference text, p_allocations jsonb,  -- [{"invoice_id":"…","amount_minor":1000}]
  p_request_key uuid default null                  -- idempotency: one key = one payment
) returns public.payments language plpgsql security definer set search_path = '' as $$
declare
  v_pay public.payments;
  v_can_confirm boolean := private.has_perm(p_org, 'finance.payment.confirm', p_branch);
  v_kind public.payment_method_kind;
  ch public.children;
  a record;
  v_total bigint := 0;
begin
  if not private.has_perm(p_org, 'finance.payment.record', p_branch) then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  if p_request_key is not null then
    select * into v_pay from public.payments where organization_id = p_org and request_key = p_request_key;
    if found then return v_pay; end if;
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception using errcode = 'P0001', message = 'BH_AMOUNT_MUST_BE_POSITIVE';
  end if;
  if p_paid_on is null or p_paid_on > private.org_today(p_org) then
    raise exception using errcode = 'P0001', message = 'BH_DATE_IN_FUTURE';
  end if;
  if p_child is not null then
    select * into ch from public.children where id = p_child and deleted_at is null;
    -- the branch is the child's branch: a branch-scoped accountant cannot book another branch's child
    if ch.id is null or ch.organization_id <> p_org or ch.branch_id is distinct from p_branch then
      raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND';
    end if;
  end if;
  if p_payer_guardian is not null and not exists (
       select 1 from public.child_guardians cg
       where cg.guardian_id = p_payer_guardian and cg.organization_id = p_org
         and (p_child is null or cg.child_id = p_child)) then
    raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND';
  end if;
  select kind into v_kind from public.payment_methods where id = p_method and organization_id = p_org and is_active;
  if v_kind is null then raise exception using errcode = 'P0001', message = 'BH_PAYMENT_METHOD_INVALID'; end if;

  insert into public.payments (organization_id, branch_id, child_id, payer_guardian_id, method_id, method_kind,
                               amount_minor, paid_on, external_reference, reported_by, status,
                               confirmed_by, confirmed_at, confirmed_via, receipt_number, request_key)
  values (p_org, p_branch, p_child, p_payer_guardian, p_method, v_kind, p_amount_minor, p_paid_on, p_reference,
          (select auth.uid()),
          case when v_can_confirm then 'confirmed'::public.payment_status else 'pending_confirmation' end,
          case when v_can_confirm then (select auth.uid()) end,
          case when v_can_confirm then now() end,
          case when v_can_confirm then 'staff' end,
          case when v_can_confirm then private.next_number(p_org, 'receipt', 'RCP') end, p_request_key)
  returning * into v_pay;

  for a in select (x->>'invoice_id')::uuid as invoice_id, (x->>'amount_minor')::bigint as amount
           from jsonb_array_elements(coalesce(p_allocations, '[]'::jsonb)) x loop
    if a.amount is null or a.amount <= 0 then
      raise exception using errcode = 'P0001', message = 'BH_AMOUNT_MUST_BE_POSITIVE';
    end if;
    perform 1 from public.invoices
      where id = a.invoice_id and organization_id = p_org and status = 'issued'
        and (p_child is null or child_id = p_child)
        and (total_minor - paid_minor) >= a.amount
      for update;
    if not found then raise exception using errcode = 'P0001', message = 'BH_ALLOCATION_EXCEEDS_BALANCE'; end if;
    v_total := v_total + a.amount;
    if v_total > p_amount_minor then raise exception using errcode = 'P0001', message = 'BH_ALLOCATION_EXCEEDS_PAYMENT'; end if;
    insert into public.payment_allocations (payment_id, invoice_id, organization_id, amount_minor)
    values (v_pay.id, a.invoice_id, p_org, a.amount);
    perform private.recompute_invoice_paid(a.invoice_id);   -- no-op effect unless confirmed
  end loop;
  return v_pay;
end $$;

-- Credit (the unallocated part of a confirmed payment) may settle an invoice of the same child, or of
-- a sibling when the payment's payer is a guardian of that sibling. It never moves to another family.
create or replace function public.apply_payment_credit(p_payment uuid, p_invoice uuid, p_amount_minor bigint)
returns public.payment_allocations language plpgsql security definer set search_path = '' as $$
declare p public.payments; i public.invoices; v_unalloc bigint; a public.payment_allocations;
begin
  if p_amount_minor is null or p_amount_minor <= 0 then raise exception using errcode = 'P0001', message = 'BH_AMOUNT_MUST_BE_POSITIVE'; end if;
  select * into p from public.payments where id = p_payment for update;
  if not found then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  if not private.has_perm(p.organization_id, 'finance.payment.record', p.branch_id) then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  if p.status <> 'confirmed' then raise exception using errcode = 'P0001', message = 'BH_PAYMENT_NOT_CONFIRMED'; end if;
  select * into i from public.invoices where id = p_invoice and organization_id = p.organization_id for update;
  if not found or i.status <> 'issued' then raise exception using errcode = 'P0001', message = 'BH_INVOICE_NOT_ISSUED'; end if;
  if p.child_id is not null and i.child_id <> p.child_id and not exists (
       select 1 from public.child_guardians cg
       where cg.child_id = i.child_id and cg.guardian_id = p.payer_guardian_id and cg.is_active) then
    raise exception using errcode = 'P0001', message = 'BH_CREDIT_OTHER_FAMILY';
  end if;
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

create or replace function public.report_payment(p_child uuid, p_method uuid, p_amount_minor bigint, p_paid_on date,
                                                 p_reference text, p_invoice uuid default null,
                                                 p_request_key uuid default null)
returns public.payments language plpgsql security definer set search_path = '' as $$
declare ch public.children; v_guardian uuid; v_kind public.payment_method_kind; v public.payments; i public.invoices;
begin
  select * into ch from public.children where id = p_child and deleted_at is null;
  if not found or not private.guardian_can(p_child, 'finance') then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  -- the same form submitted twice (double tap, retry) returns the first payment
  if p_request_key is not null then
    select * into v from public.payments where organization_id = ch.organization_id and request_key = p_request_key;
    if found then return v; end if;
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 then raise exception using errcode = 'P0001', message = 'BH_AMOUNT_MUST_BE_POSITIVE'; end if;
  if p_paid_on > current_date then raise exception using errcode = 'P0001', message = 'BH_DATE_IN_FUTURE'; end if;
  select g.id into v_guardian from public.guardians g join public.child_guardians cg on cg.guardian_id = g.id
   where cg.child_id = p_child and cg.is_active and g.user_id = (select auth.uid()) limit 1;
  select kind into v_kind from public.payment_methods where id = p_method and organization_id = ch.organization_id and is_active;
  if v_kind is null then raise exception using errcode = 'P0001', message = 'BH_PAYMENT_METHOD_INVALID'; end if;
  insert into public.payments (organization_id, branch_id, child_id, payer_guardian_id, method_id, method_kind, amount_minor,
                               currency, paid_on, external_reference, reported_by, reported_by_guardian, request_key)
  values (ch.organization_id, ch.branch_id, ch.id, v_guardian, p_method, v_kind, p_amount_minor,
          (select currency from public.organizations where id = ch.organization_id), p_paid_on, p_reference,
          (select auth.uid()), true, p_request_key)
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
  v_left bigint;   -- tuition not yet discounted: all discounts together never exceed the tuition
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
    v_left := e.plan_amount;
    for d in
      select ds.* from public.enrollment_discounts ed join public.discounts ds on ds.id = ed.discount_id
      where ed.enrollment_id = e.id and ds.is_active and ds.deleted_at is null
        and (ds.valid_from is null or ds.valid_from <= v_end) and (ds.valid_to is null or ds.valid_to >= v_start)
      order by ds.id
    loop
      v_has_sibling := v_has_sibling or d.reason_code = 'sibling';
      v_disc := least(v_left, case when d.kind = 'percent' then private.bps_of(e.plan_amount, d.value) else d.value end);
      v_left := v_left - greatest(v_disc, 0);
      if v_disc > 0 then
        insert into public.invoice_lines (invoice_id, organization_id, kind, description, quantity, unit_amount_minor,
                                          amount_minor, discount_id, sort)
        values (inv.id, p_org, 'discount', d.name->>'az', 1, -v_disc, -v_disc, d.id, 2);
      end if;
    end loop;

    if v_sibling.id is not null and not v_has_sibling
       and private.has_older_enrolled_sibling(e.child_id, v_start, v_end) then
      v_disc := least(v_left, case when v_sibling.kind = 'percent' then private.bps_of(e.plan_amount, v_sibling.value)
                                    else v_sibling.value end);
      if v_disc > 0 then
      insert into public.invoice_lines (invoice_id, organization_id, kind, description, quantity, unit_amount_minor,
                                        amount_minor, discount_id, sort)
      values (inv.id, p_org, 'discount', v_sibling.name->>'az', 1, -v_disc, -v_disc, v_sibling.id, 3);
      end if;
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

revoke all on function public.record_payment(uuid, uuid, uuid, uuid, uuid, bigint, date, text, jsonb, uuid),
  public.report_payment(uuid, uuid, bigint, date, text, uuid, uuid) from public, anon;
grant execute on function public.record_payment(uuid, uuid, uuid, uuid, uuid, bigint, date, text, jsonb, uuid),
  public.report_payment(uuid, uuid, bigint, date, text, uuid, uuid) to authenticated;
