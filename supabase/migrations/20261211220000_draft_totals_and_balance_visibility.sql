-- =============================================================================
-- Presora 2200 — running totals for draft invoices; balances only for finance viewers.
--
-- 1. Draft invoices showed 0 totals until issued (totals were computed only by issue_invoice), so
--    the API returned a misleading amount while staff built a draft. Totals of DRAFTS are now kept
--    current from their lines, using the same formulas as issue_invoice. Issued invoices are untouched
--    (their lines and totals are immutable — guard_invoice_lines / guard_invoice).
-- 2. v_child_balances returned a zero row to anyone who can see the child (teachers, guardians
--    without finance access). Rows are now limited to finance.read staff and guardians with
--    can_view_finance.
-- =============================================================================
create or replace function private.recompute_draft_totals() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_invoice uuid := coalesce(new.invoice_id, old.invoice_id);
begin
  update public.invoices set
    subtotal_minor = coalesce((select sum(amount_minor) from public.invoice_lines where invoice_id = v_invoice and amount_minor > 0), 0),
    discount_minor = coalesce((select -sum(amount_minor) from public.invoice_lines where invoice_id = v_invoice and amount_minor < 0), 0),
    total_minor    = greatest(coalesce((select sum(amount_minor) from public.invoice_lines where invoice_id = v_invoice), 0), 0)
  where id = v_invoice and status = 'draft';
  return null;
end $$;

create trigger draft_totals after insert or update or delete on public.invoice_lines
  for each row execute function private.recompute_draft_totals();

create or replace view public.v_child_balances with (security_invoker = true) as
select c.id as child_id, c.organization_id, c.branch_id,
       private.org_currency(c.organization_id) as currency,
       coalesce((select sum(i.balance_minor) from public.invoices i
                 where i.child_id = c.id and i.status = 'issued'), 0)::bigint as outstanding_minor,
       coalesce((select sum(i.balance_minor) from public.invoices i
                 where i.child_id = c.id and i.status = 'issued' and i.balance_minor > 0
                   and i.due_date < private.org_today(c.organization_id)), 0)::bigint as overdue_minor,
       coalesce((select sum(pc.unallocated_minor) from public.v_payment_credits pc where pc.child_id = c.id), 0)::bigint as credit_minor,
       coalesce((select sum(p.amount_minor) from public.payments p
                 where p.child_id = c.id and p.status = 'pending_confirmation'), 0)::bigint as pending_confirmation_minor
from public.children c
where private.has_perm(c.organization_id, 'finance.read', c.branch_id) or private.guardian_can(c.id, 'finance');
