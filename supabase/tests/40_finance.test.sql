-- Financial engine: invoice calculations, partial payments, confirmation, rejection, overpayment credit,
-- void rules, recurring monthly invoices with sibling discounts, late fees, reconciliation, immutability.
begin;
\ir harness/fixtures.sql

-- ---- Integer money helpers ------------------------------------------------------------------------
select pg_temp.check(private.bps_of(33333, 1000) = 3333, '10% of 333.33 rounds half-up to 33.33');
select pg_temp.check(private.bps_of(33335, 1000) = 3334, '10% of 333.35 rounds half-up to 33.34');
select pg_temp.check(private.line_amount(1.5, 333) = 500, '1.5 x 3.33 = 5.00 (half away from zero, exact decimal)');
select pg_temp.check(private.line_amount(3, 1999) = 5997, '3 x 19.99 = 59.97');

-- ---- Draft, lines, issue ---------------------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');      -- accountant
create temp table ids (k text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
insert into ids select 'inv1', (public.create_draft_invoice('50000000-0000-0000-0000-0000000000a1', '2026-11-01', '2026-11-30', '2026-11-10')).id;
select public.add_invoice_line((select id from ids where k = 'inv1'), 'tuition', 'DEMO tuition', 1, 40000);
select public.add_invoice_line((select id from ids where k = 'inv1'), 'fee', 'DEMO materials', 1.5, 333);
select public.add_invoice_line((select id from ids where k = 'inv1'), 'discount', 'DEMO discount', 1, -2000);
select pg_temp.throws(format($$select public.add_invoice_line(%L, 'discount', 'bad', 1, 500)$$, (select id from ids where k = 'inv1')),
  'BH_DISCOUNT_MUST_BE_NEGATIVE', 'discount lines must be negative');
select pg_temp.throws(format($$select public.add_invoice_line(%L, 'tuition', 'bad', 1, -5)$$, (select id from ids where k = 'inv1')),
  'BH_AMOUNT_MUST_BE_POSITIVE', 'tuition lines must be positive');
select pg_temp.check((select (status, total_minor) from public.invoices where id = (select id from ids where k = 'inv1')) = ('draft'::public.invoice_status, 38500::bigint),
  'draft totals stay current while lines are added');
select public.issue_invoice((select id from ids where k = 'inv1'));
select pg_temp.check((select (subtotal_minor, discount_minor, total_minor, balance_minor, currency)
                      from public.invoices where id = (select id from ids where k = 'inv1')) = (40500::bigint, 2000::bigint, 38500::bigint, 38500::bigint, 'AZN'::char(3)),
  'issued totals: subtotal 405.00, discount 20.00, total 385.00 AZN');
select pg_temp.check((select number from public.invoices where id = (select id from ids where k = 'inv1')) ~ '^INV-\d{4}-000001$', 'gapless invoice number assigned on issue');
select pg_temp.throws(format($$select public.add_invoice_line(%L, 'fee', 'late', 1, 100)$$, (select id from ids where k = 'inv1')),
  'BH_INVOICE_IMMUTABLE', 'issued invoice lines are immutable');
select pg_temp.throws(format($$select public.discard_draft_invoice(%L)$$, (select id from ids where k = 'inv1')),
  'BH_INVOICE_IMMUTABLE', 'issued invoice cannot be discarded');

-- ---- Partial payment by staff (confirmed immediately: accountant may confirm) ----------------------
insert into ids select 'pay1', (public.record_payment('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a',
  '50000000-0000-0000-0000-0000000000a1','60000000-0000-0000-0000-0000000000c1','70000000-0000-0000-0000-0000000000a1',
  10000, '2026-11-05', 'DEMO-1', json_build_array(json_build_object('invoice_id', (select id from ids where k = 'inv1'), 'amount_minor', 10000))::jsonb)).id;
select pg_temp.check((select status::text || ':' || (receipt_number ~ '^RCP-\d{4}-000001$')::text from public.payments where id = (select id from ids where k = 'pay1'))
  = 'confirmed:true', 'staff payment confirmed with receipt number');
select pg_temp.check((select balance_minor from public.invoices where id = (select id from ids where k = 'inv1')) = 28500, 'partial payment leaves 285.00 outstanding');
select pg_temp.check((select display_status from public.v_invoice_status where id = (select id from ids where k = 'inv1')) in ('partially_paid','overdue'),
  'derived status: partially paid / overdue');
reset role;

-- ---- Guardian reports a payment: a claim, not counted until confirmed ----------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
insert into ids select 'pay2', (public.report_payment('50000000-0000-0000-0000-0000000000a1','70000000-0000-0000-0000-0000000000a1',
  5000, '2026-11-20', 'DEMO bank ref', (select id from ids where k = 'inv1'))).id;
select pg_temp.check((select status from public.payments where id = (select id from ids where k = 'pay2')) = 'pending_confirmation', 'guardian report is pending');
select pg_temp.check((select balance_minor from public.invoices where id = (select id from ids where k = 'inv1')) = 28500, 'pending payment does not reduce the balance');
select pg_temp.check((select pending_confirmation_minor from public.v_child_balances where child_id = '50000000-0000-0000-0000-0000000000a1') = 5000,
  'pending amount shown separately');
select pg_temp.throws(format('select public.confirm_payment(%L)', (select id from ids where k = 'pay2')), 'BH_FORBIDDEN', 'guardian cannot confirm');
select pg_temp.throws($$select public.report_payment('50000000-0000-0000-0000-0000000000a1','70000000-0000-0000-0000-0000000000a1', 100, current_date + 3, 'x')$$,
  'BH_DATE_IN_FUTURE', 'payment date cannot be in the future');
insert into ids select 'pay3', (public.report_payment('50000000-0000-0000-0000-0000000000a1','70000000-0000-0000-0000-0000000000a1', 1000, '2026-11-21', 'DEMO dup')).id;
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');      -- teacher
select pg_temp.throws(format('select public.confirm_payment(%L)', (select id from ids where k = 'pay2')), 'BH_FORBIDDEN', 'teacher cannot confirm payments');
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select public.confirm_payment((select id from ids where k = 'pay2'));
select pg_temp.check((select balance_minor from public.invoices where id = (select id from ids where k = 'inv1')) = 23500, 'confirmed guardian payment reduces the balance');
select pg_temp.throws(format('select public.reject_payment(%L, %L)', (select id from ids where k = 'pay3'), 'no'), 'BH_REASON_REQUIRED', 'rejection needs a reason');
select public.reject_payment((select id from ids where k = 'pay3'), 'DEMO not received at the bank');
select pg_temp.throws(format('select public.confirm_payment(%L)', (select id from ids where k = 'pay3')), 'BH_PAYMENT_NOT_PENDING', 'rejected payment cannot be confirmed later');

-- ---- Overpayment -> credit -> applied to the sibling's invoice ------------------------------------
insert into ids select 'inv2', (public.create_draft_invoice('50000000-0000-0000-0000-0000000000a3')).id;
select public.add_invoice_line((select id from ids where k = 'inv2'), 'tuition', 'DEMO tuition sibling', 1, 12000);
select public.issue_invoice((select id from ids where k = 'inv2'));
insert into ids select 'pay4', (public.record_payment('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a',
  '50000000-0000-0000-0000-0000000000a1','60000000-0000-0000-0000-0000000000c1','70000000-0000-0000-0000-0000000000a1',
  30000, '2026-11-25', 'DEMO-2', json_build_array(json_build_object('invoice_id', (select id from ids where k = 'inv1'), 'amount_minor', 23500))::jsonb)).id;
select pg_temp.check((select balance_minor from public.invoices where id = (select id from ids where k = 'inv1')) = 0, 'invoice 1 fully paid');
select pg_temp.check((select unallocated_minor from public.v_payment_credits where payment_id = (select id from ids where k = 'pay4')) = 6500, 'overpayment of 65.00 kept as credit');
select pg_temp.check((select credit_minor from public.v_child_balances where child_id = '50000000-0000-0000-0000-0000000000a1') = 6500, 'credit visible on the child balance');
select public.apply_payment_credit((select id from ids where k = 'pay4'), (select id from ids where k = 'inv2'), 6500);
select pg_temp.check((select balance_minor from public.invoices where id = (select id from ids where k = 'inv2')) = 5500, 'credit applied to sibling invoice');
select pg_temp.throws(format('select public.apply_payment_credit(%L, %L, 1)', (select id from ids where k = 'pay4'), (select id from ids where k = 'inv2')),
  'BH_ALLOCATION_EXCEEDS_PAYMENT', 'credit cannot be applied twice');
select pg_temp.throws(format($$select public.record_payment('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a',
  '50000000-0000-0000-0000-0000000000a3', null,'70000000-0000-0000-0000-0000000000a1', 100, current_date, null, %L)$$,
  json_build_array(json_build_object('invoice_id', (select id from ids where k = 'inv2'), 'amount_minor', 200))::text),
  'BH_ALLOCATION_EXCEEDS_PAYMENT', 'allocation larger than the payment refused');
select pg_temp.throws(format($$select public.record_payment('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a',
  '50000000-0000-0000-0000-0000000000a3', null,'70000000-0000-0000-0000-0000000000a1', 9000, current_date, null, %L)$$,
  json_build_array(json_build_object('invoice_id', (select id from ids where k = 'inv2'), 'amount_minor', 9000))::text),
  'BH_ALLOCATION_EXCEEDS_BALANCE', 'allocation larger than the balance refused');

-- ---- Void rules -------------------------------------------------------------------------------
select pg_temp.throws(format('select public.void_invoice(%L, %L)', (select id from ids where k = 'inv1'), 'DEMO wrong child'), 'BH_INVOICE_HAS_PAYMENTS',
  'invoice with payments cannot be voided');
insert into ids select 'inv3', (public.create_draft_invoice('50000000-0000-0000-0000-0000000000a2')).id;
select public.add_invoice_line((select id from ids where k = 'inv3'), 'fee', 'DEMO excursion (one-time fee)', 1, 1500);
select public.issue_invoice((select id from ids where k = 'inv3'));
select pg_temp.check((select total_minor from public.invoices where id = (select id from ids where k = 'inv3')) = 1500, 'one-time fee invoice');
select pg_temp.check((public.void_invoice((select id from ids where k = 'inv3'), 'DEMO excursion cancelled')).status = 'void', 'unpaid invoice voided with reason');
select pg_temp.throws(format('select public.void_payment(%L, %L)', (select id from ids where k = 'pay1'), 'DEMO entered twice'), 'BH_MFA_REQUIRED', 'voiding a payment needs MFA (aal2)');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4', 'aal2');
select public.void_payment((select id from ids where k = 'pay1'), 'DEMO entered twice');
select pg_temp.check((select balance_minor from public.invoices where id = (select id from ids where k = 'inv1')) = 10000,
  'voided payment stops counting: 100.00 outstanding again');
select pg_temp.check((select receipt_number from public.payments where id = (select id from ids where k = 'pay1')) is not null, 'voided payment keeps its receipt number');
select pg_temp.check((select count(*) from public.finance_reconciliation('10000000-0000-0000-0000-00000000000a')) = 0, 'reconciliation: ledger consistent');
reset role;

-- ---- Guardian payment history --------------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check((select count(*) from public.payments) = 4, 'mother sees the payment history of her children');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c2');
select pg_temp.check((select count(*) from public.payments) = 0, 'grandmother (no finance right) sees none');
reset role;

-- ---- Tamper resistance (even a superuser session hits the triggers) ----------------------------
select pg_temp.throws(format('update public.payments set amount_minor = 1 where id = %L', (select id from ids where k = 'pay2')), 'BH_PAYMENT_IMMUTABLE', 'payment amount immutable');
select pg_temp.throws(format($$update public.payments set status = 'pending_confirmation' where id = %L$$, (select id from ids where k = 'pay2')), 'BH_PAYMENT_TRANSITION_INVALID', 'confirmed payment cannot go back to pending');
select pg_temp.throws('update public.payment_allocations set amount_minor = 1', 'BH_ALLOCATION_IMMUTABLE', 'allocations are append-only');
select pg_temp.throws(format('delete from public.payments where id = %L', (select id from ids where k = 'pay2')), 'BH_DELETE_FORBIDDEN', 'payments cannot be deleted');
select pg_temp.throws(format('update public.invoices set total_minor = 1 where id = %L', (select id from ids where k = 'inv1')), 'BH_INVOICE_IMMUTABLE', 'issued invoice totals immutable');
select pg_temp.throws(format('delete from public.invoice_lines where invoice_id = %L', (select id from ids where k = 'inv1')), 'BH_INVOICE_IMMUTABLE', 'issued invoice lines cannot be deleted');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select pg_temp.throws($$insert into public.payments (organization_id, branch_id, amount_minor, method_id, method_kind, paid_on, reported_by, status)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a', 100,'70000000-0000-0000-0000-0000000000a1','cash', current_date,
          '00000000-0000-0000-0000-0000000000a4','confirmed')$$, '42501', 'no direct writes to payments, even for the accountant');
reset role;

-- ---- Recurring monthly invoices with automatic sibling discount -----------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select pg_temp.check((select (created, issued) from public.generate_monthly_invoices('10000000-0000-0000-0000-00000000000a', '2026-12-01', null, true)) = (3, 3),
  'December run: 3 invoices created and issued');
select pg_temp.check((select (created, issued) from public.generate_monthly_invoices('10000000-0000-0000-0000-00000000000a', '2026-12-15', null, true)) = (0, 0),
  're-running the month is idempotent');
select pg_temp.check((select total_minor from public.invoices where generation_key = 'enr:51000000-0000-0000-0000-0000000000a1:2026-12') = 40000, 'eldest sibling pays full tuition');
select pg_temp.check((select total_minor from public.invoices where generation_key = 'enr:51000000-0000-0000-0000-0000000000a3:2026-12') = 36000, 'younger sibling gets 10% sibling discount');
select pg_temp.check((select total_minor from public.invoices where generation_key = 'enr:51000000-0000-0000-0000-0000000000a2:2026-12') = 40000, 'only child pays full tuition');
select pg_temp.check((select due_date from public.invoices where generation_key = 'enr:51000000-0000-0000-0000-0000000000a1:2026-12') = '2026-12-05', 'due date from fee plan due day');

-- ---- Late payment records ---------------------------------------------------------------------
select pg_temp.check(public.apply_late_fees('10000000-0000-0000-0000-00000000000a', '2026-12-20') = 3, 'three overdue invoices get a separate late-fee invoice');
select pg_temp.check(public.apply_late_fees('10000000-0000-0000-0000-00000000000a', '2027-02-01') = 0, 'late fees are not charged twice nor on late-fee invoices');
select pg_temp.check((select total_minor from public.invoices where generation_key = 'late:' ||
                      (select id from public.invoices where generation_key = 'enr:51000000-0000-0000-0000-0000000000a1:2026-12')) = 500, 'late fee 5.00 per policy');
select pg_temp.check((select count(*) from public.finance_reconciliation('10000000-0000-0000-0000-00000000000a')) = 0, 'reconciliation still clean');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');      -- admissions: no finance
select pg_temp.throws($$select public.apply_late_fees('10000000-0000-0000-0000-00000000000a', '2026-12-20')$$, 'BH_FORBIDDEN', 'admissions cannot apply late fees');
reset role;

select pg_temp.check((select count(*) from public.audit_log where action in ('payment.confirmed','payment.rejected','payment.voided','payment.report',
                      'payment.apply_credit','invoice.generate_monthly','invoice.late_fees')) >= 7, 'payment mutations audited with domain verbs');
select pg_temp.check((select count(*) from public.audit_log where entity_type = 'payments' and action = 'INSERT') >= 4, 'payment rows audited');
rollback;
