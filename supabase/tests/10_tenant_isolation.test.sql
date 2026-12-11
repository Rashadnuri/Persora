-- Cross-tenant access: an owner of B must see and change nothing of A, and vice versa.
begin;
\ir harness/fixtures.sql

-- seed some A data as A's owner/accountant so there is something to leak
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
create temp table a_inv on commit drop as
  select (public.create_draft_invoice('50000000-0000-0000-0000-0000000000a1')).id as id;
select public.add_invoice_line((select id from a_inv), 'fee', 'DEMO fee', 1, 5000);
select public.issue_invoice((select id from a_inv));
select public.record_payment('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a',
  '50000000-0000-0000-0000-0000000000a1','60000000-0000-0000-0000-0000000000c1','70000000-0000-0000-0000-0000000000a1',
  2000, current_date, null, json_build_array(json_build_object('invoice_id', (select id from a_inv), 'amount_minor', 2000))::jsonb);
reset role;
insert into public.attendance_records (organization_id, branch_id, classroom_id, child_id, date, status) values
 ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1','50000000-0000-0000-0000-0000000000a1', current_date, 'present');
insert into public.daily_reports (organization_id, branch_id, classroom_id, child_id, date, status) values
 ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1','50000000-0000-0000-0000-0000000000a1', current_date, 'published');

-- ---- reads ------------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check((select count(*) from public.organizations where id = '10000000-0000-0000-0000-00000000000a') = 0, 'B: no A organization');
select pg_temp.check((select count(*) from public.branches where organization_id = '10000000-0000-0000-0000-00000000000a') = 0, 'B: no A branches');
select pg_temp.check((select count(*) from public.organization_members where organization_id = '10000000-0000-0000-0000-00000000000a') = 0, 'B: no A members');
select pg_temp.check((select count(*) from public.children where organization_id = '10000000-0000-0000-0000-00000000000a') = 0, 'B: no A children');
select pg_temp.check((select count(*) from public.guardians where organization_id = '10000000-0000-0000-0000-00000000000a') = 0, 'B: no A guardians');
select pg_temp.check((select count(*) from public.child_guardians where organization_id = '10000000-0000-0000-0000-00000000000a') = 0, 'B: no A guardian links');
select pg_temp.check((select count(*) from public.enrollments where organization_id = '10000000-0000-0000-0000-00000000000a') = 0, 'B: no A enrollments');
select pg_temp.check((select count(*) from public.classrooms where organization_id = '10000000-0000-0000-0000-00000000000a') = 0, 'B: no A classrooms');
select pg_temp.check((select count(*) from public.teachers where organization_id = '10000000-0000-0000-0000-00000000000a') = 0, 'B: no A teachers');
select pg_temp.check((select count(*) from public.subjects where organization_id = '10000000-0000-0000-0000-00000000000a') = 0, 'B: no A subjects');
select pg_temp.check((select count(*) from public.attendance_records where organization_id = '10000000-0000-0000-0000-00000000000a') = 0, 'B: no A attendance');
select pg_temp.check((select count(*) from public.daily_reports where organization_id = '10000000-0000-0000-0000-00000000000a') = 0, 'B: no A daily reports');
select pg_temp.check((select count(*) from public.invoices where organization_id = '10000000-0000-0000-0000-00000000000a') = 0, 'B: no A invoices');
select pg_temp.check((select count(*) from public.invoice_lines where organization_id = '10000000-0000-0000-0000-00000000000a') = 0, 'B: no A invoice lines');
select pg_temp.check((select count(*) from public.payments where organization_id = '10000000-0000-0000-0000-00000000000a') = 0, 'B: no A payments');
select pg_temp.check((select count(*) from public.fee_plans where organization_id = '10000000-0000-0000-0000-00000000000a') = 0, 'B: no A fee plans');
select pg_temp.check((select count(*) from public.v_child_balances where organization_id = '10000000-0000-0000-0000-00000000000a') = 0, 'B: no A balances');
select pg_temp.check((select count(*) from public.audit_log where organization_id = '10000000-0000-0000-0000-00000000000a') = 0, 'B: no A audit log');
select pg_temp.check((select count(*) from public.children) = 1, 'B sees exactly its own child');
reset role;

-- and the reverse direction
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check((select count(*) from public.children where organization_id = '10000000-0000-0000-0000-00000000000b') = 0, 'A: no B children');
select pg_temp.check((select count(*) from public.guardians where organization_id = '10000000-0000-0000-0000-00000000000b') = 0, 'A: no B guardians');
select pg_temp.check((select count(*) from public.subjects where organization_id = '10000000-0000-0000-0000-00000000000b') = 0, 'A: no B subjects');
reset role;

-- ---- writes and RPCs with A ids, as B's owner --------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select pg_temp.throws($$insert into public.children (organization_id, branch_id, first_name, last_name, birth_date)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','X','Y','2022-01-01')$$,
  '42501', 'B cannot insert a child into A');
select pg_temp.check(pg_temp.affected($$update public.children set first_name = 'HACK' where id = '50000000-0000-0000-0000-0000000000a1'$$) = 0,
  'B update of A child affects no row');
select pg_temp.check(pg_temp.affected($$delete from public.guardians where organization_id = '10000000-0000-0000-0000-00000000000a'$$) = 0,
  'B delete of A guardians affects no row');
select pg_temp.throws($$select public.create_draft_invoice('50000000-0000-0000-0000-0000000000a1')$$, 'BH_FORBIDDEN', 'B cannot draft A invoice');
select pg_temp.throws(format('select public.issue_invoice(%L)', (select id from a_inv)), 'BH_FORBIDDEN', 'B cannot issue A invoice');
select pg_temp.throws(format('select public.void_invoice(%L, %L)', (select id from a_inv), 'DEMO reason'), 'BH_FORBIDDEN', 'B cannot void A invoice');
select pg_temp.throws($$select public.record_payment('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a',
  '50000000-0000-0000-0000-0000000000a1',null,'70000000-0000-0000-0000-0000000000a1',100,current_date,null,'[]')$$, 'BH_FORBIDDEN', 'B cannot record A payment');
select pg_temp.throws($$select public.generate_monthly_invoices('10000000-0000-0000-0000-00000000000a', '2026-12-01')$$, 'BH_FORBIDDEN', 'B cannot generate A invoices');
select pg_temp.throws($$select public.finance_reconciliation('10000000-0000-0000-0000-00000000000a')$$, 'BH_FORBIDDEN', 'B cannot read A reconciliation');
select pg_temp.throws($$select public.enroll_child('50000000-0000-0000-0000-0000000000a1','40000000-0000-0000-0000-0000000000a1',null,'2027-01-01')$$, 'BH_FORBIDDEN', 'B cannot enroll A child');
select pg_temp.throws($$select * from public.create_invitation('10000000-0000-0000-0000-00000000000a','staff','x@demo.test',null,'admin')$$, 'BH_FORBIDDEN', 'B cannot invite into A');
select pg_temp.throws($$select public.assign_role('30000000-0000-0000-0000-0000000000a2','admin')$$, 'BH_FORBIDDEN', 'B cannot grant roles in A');
select pg_temp.throws($$select public.generate_lessons('40000000-0000-0000-0000-0000000000a1', current_date, current_date + 7)$$, 'BH_FORBIDDEN', 'B cannot generate A lessons');
select pg_temp.throws($$select public.enroll_child('50000000-0000-0000-0000-0000000000b1','40000000-0000-0000-0000-0000000000a1',null,'2027-01-01')$$, 'BH_NOT_FOUND', 'B child cannot be enrolled into an A classroom');
select pg_temp.check(not public.can_access_object('child-documents', '10000000-0000-0000-0000-00000000000a/50000000-0000-0000-0000-0000000000a1/' || gen_random_uuid() || '.pdf'), 'B cannot read A child documents');
reset role;

-- A guardian of B's child sees nothing of A and vice versa
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check((select count(*) from public.children) = 1 and (select count(*) from public.invoices) = 0, 'guardian B sees only own child, no A invoices');
reset role;

-- Anonymous visitors see no tenant data at all
select pg_temp.act_anon();
select pg_temp.check((select count(*) from public.children) = 0, 'anon: no children');
select pg_temp.check((select count(*) from public.invoices) = 0, 'anon: no invoices');
select pg_temp.check((select count(*) from public.guardians) = 0, 'anon: no guardians');
select pg_temp.check((select count(*) from public.listings) = 1, 'anon: only the published listing');
select pg_temp.check((select count(*) from public.v_public_teachers) = 1, 'anon: only teachers who opted in to a public profile');
reset role;

rollback;
