-- Presora migration 1100_finance_rpcs — split verbatim from the approved design baseline (docs/sql/schema.sql v0.1, lines 1428-1596).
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
