-- Finance edge cases (production-readiness audit, 2026-12-11; migration 2800).
-- Stacked discounts, rounding, idempotent re-generation, mid-month transfer, partial and over-
-- payment, duplicate submissions, reversal and history, guardian visibility, reconciliation.
begin;
\ir harness/fixtures.sql
create temp table k (name text primary key, id uuid) on commit drop;
grant all on k to authenticated;
create function pg_temp.bal(p_child uuid) returns bigint language sql as
  $$ select coalesce((select outstanding_minor from public.v_child_balances where child_id = p_child), 0) $$;
create function pg_temp.credit(p_child uuid) returns bigint language sql as
  $$ select coalesce((select credit_minor from public.v_child_balances where child_id = p_child), 0) $$;
grant execute on all functions in schema pg_temp to public;

-- ---- 1. monthly generation: stacked discounts never exceed the tuition --------------------------
insert into public.discounts (id, organization_id, name, kind, value, reason_code) values
 ('95000000-0000-0000-0000-0000000000a7','10000000-0000-0000-0000-00000000000a','{"az":"DEMO 70%"}','percent',7000,'scholarship'),
 ('95000000-0000-0000-0000-0000000000a8','10000000-0000-0000-0000-00000000000a','{"az":"DEMO 50%"}','percent',5000,'staff'),
 ('95000000-0000-0000-0000-0000000000a9','10000000-0000-0000-0000-00000000000a','{"az":"DEMO 33.33 fixed"}','fixed',3333,'other');
insert into public.enrollment_discounts (enrollment_id, discount_id, organization_id) values
 ('51000000-0000-0000-0000-0000000000a2','95000000-0000-0000-0000-0000000000a7','10000000-0000-0000-0000-00000000000a'),
 ('51000000-0000-0000-0000-0000000000a2','95000000-0000-0000-0000-0000000000a8','10000000-0000-0000-0000-00000000000a'),
 ('51000000-0000-0000-0000-0000000000a3','95000000-0000-0000-0000-0000000000a9','10000000-0000-0000-0000-00000000000a');
-- child One moves from room 1 to room 2 on 16 December (ended enrollment + new one)
update public.enrollments set status = 'ended', ends_on = '2026-12-15' where id = '51000000-0000-0000-0000-0000000000a1';
insert into public.enrollments (id, organization_id, branch_id, child_id, classroom_id, fee_plan_id, status, starts_on) values
 ('51000000-0000-0000-0000-0000000000aa','10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a',
  '50000000-0000-0000-0000-0000000000a1','40000000-0000-0000-0000-0000000000a2','90000000-0000-0000-0000-0000000000a1','active','2026-12-16');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select pg_temp.check((select created from public.generate_monthly_invoices('10000000-0000-0000-0000-00000000000a', '2026-12-01', null, true)) = 3,
  'December generated: one invoice per enrolled child');
select pg_temp.check((select created from public.generate_monthly_invoices('10000000-0000-0000-0000-00000000000a', '2026-12-01', null, true)) = 0,
  're-running the same month creates nothing (idempotent)');
select pg_temp.check((select count(*) from public.invoices where child_id = '50000000-0000-0000-0000-0000000000a1' and period_start = '2026-12-01') = 1,
  'a child transferred mid-month is billed once, not twice');
select pg_temp.check((select total_minor from public.invoices where child_id = '50000000-0000-0000-0000-0000000000a2') = 0,
  '70% + 50% discounts reduce the invoice to zero, not below');
select pg_temp.check((select sum(amount_minor) from public.invoice_lines l join public.invoices i on i.id = l.invoice_id
                      where i.child_id = '50000000-0000-0000-0000-0000000000a2') = 0,
  'invoice lines add up to the invoice total (discount lines capped at the tuition)');
-- Child Three: younger sibling of Child One (both of the mother) -> 10% sibling + 33.33 fixed
select pg_temp.check((select total_minor from public.invoices where child_id = '50000000-0000-0000-0000-0000000000a3') = 40000 - 3333 - 4000,
  'fixed and sibling discounts combine exactly in integer minor units (400.00 - 33.33 - 40.00 = 326.67)');
select pg_temp.check(not exists (
  select 1 from public.invoices i where i.organization_id = '10000000-0000-0000-0000-00000000000a'
    and i.total_minor <> (select coalesce(sum(amount_minor), 0) from public.invoice_lines where invoice_id = i.id)),
  'every invoice total equals the sum of its lines');
insert into k select 'inv3', id from public.invoices where child_id = '50000000-0000-0000-0000-0000000000a3';
insert into k select 'inv1', id from public.invoices where child_id = '50000000-0000-0000-0000-0000000000a1';

-- ---- 2. rounding of quantities and percentages ---------------------------------------------------
insert into k select 'draft', (public.create_draft_invoice('50000000-0000-0000-0000-0000000000a1', null, null, current_date + 7, null)).id;
select public.add_invoice_line((select id from k where name = 'draft'), 'fee', 'DEMO 1.5 days', 1.5, 3333, null, null);
select pg_temp.check((select total_minor from public.invoices where id = (select id from k where name = 'draft')) = 5000,
  '1.5 x 33.33 = 49.995 rounds half-up to 50.00');
select pg_temp.throws(format($$select public.add_invoice_line(%L, 'tuition', 'DEMO', 1, -100, null, null)$$, (select id from k where name = 'draft')),
  'BH_AMOUNT_MUST_BE_POSITIVE', 'a charge line cannot be negative');
select public.discard_draft_invoice((select id from k where name = 'draft'));

-- ---- 3. partial payment, overpayment, duplicates -------------------------------------------------
select pg_temp.check(pg_temp.bal('50000000-0000-0000-0000-0000000000a3') = 32667, 'Child Three owes 326.67');
insert into k values ('key1', gen_random_uuid());
insert into k select 'p1', (public.record_payment('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a',
  '50000000-0000-0000-0000-0000000000a3', null, '70000000-0000-0000-0000-0000000000a1', 15000, current_date, null,
  jsonb_build_array(jsonb_build_object('invoice_id', (select id from k where name = 'inv3'), 'amount_minor', 15000)),
  (select id from k where name = 'key1'))).id;
select pg_temp.check(pg_temp.bal('50000000-0000-0000-0000-0000000000a3') = 17667, 'partial cash payment of 150.00 leaves 176.67');
select pg_temp.check((select (public.record_payment('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a',
  '50000000-0000-0000-0000-0000000000a3', null, '70000000-0000-0000-0000-0000000000a1', 15000, current_date, null,
  jsonb_build_array(jsonb_build_object('invoice_id', (select id from k where name = 'inv3'), 'amount_minor', 15000)),
  (select id from k where name = 'key1'))).id) = (select id from k where name = 'p1'),
  'the same form submitted twice returns the first payment');
select pg_temp.check((select count(*) from public.payments where child_id = '50000000-0000-0000-0000-0000000000a3') = 1,
  'duplicate submission did not book a second payment');
select pg_temp.check(pg_temp.bal('50000000-0000-0000-0000-0000000000a3') = 17667, 'balance unchanged by the duplicate');
select pg_temp.throws(format($$select public.record_payment('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a',
  '50000000-0000-0000-0000-0000000000a3', null, '70000000-0000-0000-0000-0000000000a1', 20000, current_date, null,
  jsonb_build_array(jsonb_build_object('invoice_id', %L, 'amount_minor', 20000)))$$, (select id from k where name = 'inv3')),
  'BH_ALLOCATION_EXCEEDS_BALANCE', 'cannot allocate more than the invoice balance');
-- overpayment: 200.00 paid, 176.67 settles the invoice, 23.33 stays as credit
insert into k select 'p2', (public.record_payment('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a',
  '50000000-0000-0000-0000-0000000000a3', '60000000-0000-0000-0000-0000000000c1', '70000000-0000-0000-0000-0000000000a1', 20000, current_date, null,
  jsonb_build_array(jsonb_build_object('invoice_id', (select id from k where name = 'inv3'), 'amount_minor', 17667)), gen_random_uuid())).id;
select pg_temp.check(pg_temp.bal('50000000-0000-0000-0000-0000000000a3') = 0, 'overpayment settles the invoice');
select pg_temp.check((select display_status from public.v_invoice_status where id = (select id from k where name = 'inv3')) = 'paid', 'invoice shown as paid');
select pg_temp.check(pg_temp.credit('50000000-0000-0000-0000-0000000000a3') = 2333, 'the 23.33 surplus is kept as credit, not lost');
-- credit settles the sibling's invoice (same payer)
select public.apply_payment_credit((select id from k where name = 'p2'), (select id from k where name = 'inv1'), 2333);
select pg_temp.check(pg_temp.bal('50000000-0000-0000-0000-0000000000a1') = 40000 - 2333, 'sibling invoice reduced by the credit');
select pg_temp.throws(format($$select public.apply_payment_credit(%L, %L, 1)$$, (select id from k where name = 'p2'), (select id from k where name = 'inv1')),
  'BH_ALLOCATION_EXCEEDS_PAYMENT', 'credit cannot be spent twice');
reset role;

-- ---- 4. guardian reports: pending until confirmed, idempotent ------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
insert into k values ('gkey', gen_random_uuid());
insert into k select 'g1', (public.report_payment('50000000-0000-0000-0000-0000000000a1', '70000000-0000-0000-0000-0000000000a1', 10000,
  current_date, 'DEMO bank ref', (select id from k where name = 'inv1'), (select id from k where name = 'gkey'))).id;
select pg_temp.check((select (public.report_payment('50000000-0000-0000-0000-0000000000a1', '70000000-0000-0000-0000-0000000000a1', 10000,
  current_date, 'DEMO bank ref', (select id from k where name = 'inv1'), (select id from k where name = 'gkey'))).id) = (select id from k where name = 'g1'),
  'a guardian''s double submission returns the first report');
select pg_temp.check(pg_temp.bal('50000000-0000-0000-0000-0000000000a1') = 37667, 'a reported (unconfirmed) payment does not reduce the balance');
select pg_temp.check((select count(*) from public.invoices where id = (select id from k where name = 'inv1')) = 1, 'mother sees the invoice');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c2');
select pg_temp.check((select count(*) from public.invoices) = 0 and (select count(*) from public.v_child_balances) = 0,
  'grandmother without finance access sees no invoice and no balance');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check((select count(*) from public.payments) = 0 and (select count(*) from public.invoices) = 0,
  'a parent of another kindergarten sees none of these records');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select public.confirm_payment((select id from k where name = 'g1'));
select pg_temp.check(pg_temp.bal('50000000-0000-0000-0000-0000000000a1') = 27667, 'confirmed guardian payment reduces the balance');

-- ---- 5. reversal keeps history -------------------------------------------------------------------
select pg_temp.throws(format($$select public.void_payment(%L, 'DEMO cash counted twice')$$, (select id from k where name = 'p1')),
  'BH_MFA_REQUIRED', 'voiding a confirmed payment requires a second factor');
select pg_temp.throws(format($$select public.void_invoice(%L, 'DEMO wrong amount')$$, (select id from k where name = 'inv3')),
  'BH_INVOICE_HAS_PAYMENTS', 'an invoice with payments cannot be voided');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4', 'aal2');
select public.void_payment((select id from k where name = 'p1'), 'DEMO cash counted twice');
select pg_temp.check(pg_temp.bal('50000000-0000-0000-0000-0000000000a3') = 15000, 'voiding the 150.00 payment re-opens 150.00');
select pg_temp.check((select display_status from public.v_invoice_status where id = (select id from k where name = 'inv3')) = 'overdue', 'invoice re-opened (past its due day 5, so overdue)');
select pg_temp.check((select status::text || '/' || receipt_number from public.payments where id = (select id from k where name = 'p1')) = 'voided/RCP-2026-000001',
  'the voided payment stays in history with its receipt number');
select pg_temp.check((select count(*) from public.finance_reconciliation('10000000-0000-0000-0000-00000000000a')) = 0,
  'reconciliation: allocations, invoice paid amounts and balances agree');
reset role;
select pg_temp.check((select count(*) from public.audit_log where action = 'payment.voided') = 1, 'the reversal is audited (checked as the database owner)');
rollback;
