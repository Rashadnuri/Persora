-- =============================================================================
-- Presora 2000 — v_invoice_status must work for guardians.
--
-- The view (1100) joined public.branches for the branch timezone. It is security_invoker, and
-- guardians cannot read branches, so a guardian saw their invoices in public.invoices but got no
-- rows from this view. The branch "today" now comes from a narrow definer helper that returns
-- only a date, never branch data.
-- =============================================================================
create or replace function private.branch_today(p_branch uuid) returns date
language sql stable security definer set search_path = '' as $$
  select (now() at time zone b.timezone)::date from public.branches b where b.id = p_branch
$$;
revoke all on function private.branch_today(uuid) from public, anon;
grant execute on function private.branch_today(uuid) to authenticated, service_role;

create or replace view public.v_invoice_status with (security_invoker = true) as
select i.id, i.organization_id, i.branch_id, i.child_id, i.number, i.total_minor, i.paid_minor, i.balance_minor, i.due_date,
       case when i.status = 'void'  then 'void'
            when i.status = 'draft' then 'draft'
            when i.paid_minor >= i.total_minor then 'paid'
            when i.due_date < private.branch_today(i.branch_id) then 'overdue'
            when i.paid_minor > 0 then 'partially_paid'
            else 'open' end as display_status
from public.invoices i;
revoke all on public.v_invoice_status from anon;
grant select on public.v_invoice_status to authenticated;
