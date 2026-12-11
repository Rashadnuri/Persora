-- RLS & finance smoke tests for schema.sql (run after test-harness.sql + schema.sql).
-- These prove the model; the full pgTAP matrix is specified in docs/09-testing-plan.md.
\set ON_ERROR_STOP 1
begin;

-- ---------- fixtures (as superuser, bypasses RLS) ----------
insert into auth.users (id, email, phone) values
 ('00000000-0000-0000-0000-0000000000a1','owner.a@demo.test',null),
 ('00000000-0000-0000-0000-0000000000b1','owner.b@demo.test',null),
 ('00000000-0000-0000-0000-0000000000a2','teacher1.a@demo.test',null),
 ('00000000-0000-0000-0000-0000000000a3','teacher2.a@demo.test',null),
 ('00000000-0000-0000-0000-0000000000a4','accountant.a@demo.test',null),
 ('00000000-0000-0000-0000-0000000000c1',null,'+994500000001'),   -- guardian with finance
 ('00000000-0000-0000-0000-0000000000c2',null,'+994500000002');   -- guardian without finance

insert into public.organizations (id, slug, display_name, is_demo, status) values
 ('10000000-0000-0000-0000-00000000000a','demo-a','DEMO — Kindergarten A', true, 'active'),
 ('10000000-0000-0000-0000-00000000000b','demo-b','DEMO — Kindergarten B', true, 'active');
insert into public.branches (id, organization_id, name) values
 ('20000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-00000000000a','DEMO — Branch A1'),
 ('20000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-00000000000b','DEMO — Branch B1');
insert into public.organization_members (id, organization_id, user_id) values
 ('30000000-0000-0000-0000-0000000000a1','10000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-0000000000a1'),
 ('30000000-0000-0000-0000-0000000000b1','10000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-0000000000b1'),
 ('30000000-0000-0000-0000-0000000000a2','10000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-0000000000a2'),
 ('30000000-0000-0000-0000-0000000000a3','10000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-0000000000a3'),
 ('30000000-0000-0000-0000-0000000000a4','10000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-0000000000a4');
insert into public.member_roles (member_id, organization_id, role, branch_id) values
 ('30000000-0000-0000-0000-0000000000a1','10000000-0000-0000-0000-00000000000a','owner',null),
 ('30000000-0000-0000-0000-0000000000b1','10000000-0000-0000-0000-00000000000b','owner',null),
 ('30000000-0000-0000-0000-0000000000a2','10000000-0000-0000-0000-00000000000a','teacher','20000000-0000-0000-0000-00000000000a'),
 ('30000000-0000-0000-0000-0000000000a3','10000000-0000-0000-0000-00000000000a','teacher','20000000-0000-0000-0000-00000000000a'),
 ('30000000-0000-0000-0000-0000000000a4','10000000-0000-0000-0000-00000000000a','accountant',null);
insert into public.classrooms (id, organization_id, branch_id, name, capacity) values
 ('40000000-0000-0000-0000-0000000000a1','10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','DEMO — Room 1', 12),
 ('40000000-0000-0000-0000-0000000000a2','10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','DEMO — Room 2', 12);
insert into public.classroom_staff (classroom_id, member_id, organization_id) values
 ('40000000-0000-0000-0000-0000000000a1','30000000-0000-0000-0000-0000000000a2','10000000-0000-0000-0000-00000000000a'),
 ('40000000-0000-0000-0000-0000000000a2','30000000-0000-0000-0000-0000000000a3','10000000-0000-0000-0000-00000000000a');
insert into public.children (id, organization_id, branch_id, first_name, last_name, birth_date, status) values
 ('50000000-0000-0000-0000-0000000000a1','10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','DEMO','Child One','2022-03-01','active'),
 ('50000000-0000-0000-0000-0000000000a2','10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','DEMO','Child Two','2021-05-01','active');
insert into public.enrollments (organization_id, branch_id, child_id, classroom_id, status, starts_on) values
 ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','50000000-0000-0000-0000-0000000000a1','40000000-0000-0000-0000-0000000000a1','active','2026-09-01'),
 ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','50000000-0000-0000-0000-0000000000a2','40000000-0000-0000-0000-0000000000a2','active','2026-09-01');
insert into public.guardians (id, organization_id, user_id, full_name, phone) values
 ('60000000-0000-0000-0000-0000000000c1','10000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-0000000000c1','DEMO Guardian 1','+994500000001'),
 ('60000000-0000-0000-0000-0000000000c2','10000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-0000000000c2','DEMO Guardian 2','+994500000002');
insert into public.child_guardians (child_id, guardian_id, organization_id, relationship, is_primary, can_view_finance) values
 ('50000000-0000-0000-0000-0000000000a1','60000000-0000-0000-0000-0000000000c1','10000000-0000-0000-0000-00000000000a','mother', true,  true),
 ('50000000-0000-0000-0000-0000000000a1','60000000-0000-0000-0000-0000000000c2','10000000-0000-0000-0000-00000000000a','grandparent', false, false);
insert into public.payment_methods (id, organization_id, kind, label) values
 ('70000000-0000-0000-0000-0000000000a1','10000000-0000-0000-0000-00000000000a','cash','{"az":"Nağd"}');
insert into public.invoices (id, organization_id, branch_id, child_id, bill_to_guardian_id) values
 ('80000000-0000-0000-0000-0000000000a1','10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','50000000-0000-0000-0000-0000000000a1','60000000-0000-0000-0000-0000000000c1');
insert into public.invoice_lines (invoice_id, organization_id, kind, description, unit_amount_minor, amount_minor) values
 ('80000000-0000-0000-0000-0000000000a1','10000000-0000-0000-0000-00000000000a','tuition','DEMO tuition', 40000, 40000),
 ('80000000-0000-0000-0000-0000000000a1','10000000-0000-0000-0000-00000000000a','discount','DEMO sibling discount', -4000, -4000);

-- ---------- helper ----------
create function pg_temp.act_as(u text) returns void language sql as
$$ select set_config('request.jwt.claim.sub', u, true), set_config('role', 'authenticated', true) $$;
create function pg_temp.check(cond boolean, label text) returns void language plpgsql as
$$ begin if not cond then raise exception 'FAIL: %', label; end if; raise notice 'PASS: %', label; end $$;

-- 1. Tenant isolation: owner B sees nothing of org A
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check((select count(*) from public.children) = 0, 'owner B cannot see org A children');
select pg_temp.check((select count(*) from public.organizations) = 1, 'owner B sees only own org');
select pg_temp.check((select count(*) from public.invoices) = 0, 'owner B cannot see org A invoices');
reset role;

-- 2. Teacher classroom scoping
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select pg_temp.check((select count(*) from public.children) = 1, 'teacher 1 sees only child in own classroom');
select pg_temp.check((select count(*) from public.invoices) = 0, 'teacher cannot see invoices');
insert into public.attendance_records (organization_id, branch_id, classroom_id, child_id, date, status)
values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1','50000000-0000-0000-0000-0000000000a1','2026-12-09','present');
select pg_temp.check(true, 'teacher 1 can take attendance in own classroom');
reset role;
do $$ begin
  perform pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
  insert into public.attendance_records (organization_id, branch_id, classroom_id, child_id, date, status)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a2','50000000-0000-0000-0000-0000000000a2','2026-12-09','present');
  raise exception 'FAIL: teacher 1 wrote attendance in another classroom';
exception when insufficient_privilege then raise notice 'PASS: teacher 1 blocked from other classroom attendance';
end $$;
reset role;

-- 3. Accountant issues invoice; numbering & totals
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select pg_temp.check((select number from public.issue_invoice('80000000-0000-0000-0000-0000000000a1')) like 'INV-____-000001', 'invoice numbered on issue');
select pg_temp.check((select total_minor from public.invoices where id = '80000000-0000-0000-0000-0000000000a1') = 36000, 'invoice total = lines incl. discount');
reset role;

-- 4. Teacher cannot record payment (definer RPC still enforces permission)
do $$ begin
  perform pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
  perform public.record_payment('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a',
     '50000000-0000-0000-0000-0000000000a1','60000000-0000-0000-0000-0000000000c1','70000000-0000-0000-0000-0000000000a1',
     10000, '2026-12-09', null, '[]');
  raise exception 'FAIL: teacher recorded payment';
exception when insufficient_privilege then raise notice 'PASS: teacher cannot record payment';
end $$;
reset role;

-- 5. Accountant records partial payment -> confirmed immediately (has confirm permission), balance reduced
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select pg_temp.check((select status::text from public.record_payment('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a',
   '50000000-0000-0000-0000-0000000000a1','60000000-0000-0000-0000-0000000000c1','70000000-0000-0000-0000-0000000000a1',
   10000, '2026-12-09', 'DEMO-REF', '[{"invoice_id":"80000000-0000-0000-0000-0000000000a1","amount_minor":10000}]')) = 'confirmed',
   'accountant payment is confirmed');
select pg_temp.check((select balance_minor from public.invoices where id = '80000000-0000-0000-0000-0000000000a1') = 26000, 'partial payment reduces balance');
select pg_temp.check((select display_status from public.v_invoice_status where id = '80000000-0000-0000-0000-0000000000a1') in ('partially_paid','overdue'), 'derived status partially paid / overdue');
reset role;

-- 6. Over-allocation rejected
do $$ begin
  perform pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
  perform public.record_payment('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a',
     '50000000-0000-0000-0000-0000000000a1','60000000-0000-0000-0000-0000000000c1','70000000-0000-0000-0000-0000000000a1',
     99999, '2026-12-09', null, '[{"invoice_id":"80000000-0000-0000-0000-0000000000a1","amount_minor":99999}]');
  raise exception 'FAIL: over-allocation accepted';
exception when raise_exception then raise notice 'PASS: over-allocation rejected (%)', sqlerrm;
end $$;
reset role;

-- 7. Guardian finance permission
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check((select count(*) from public.invoices) = 1, 'guardian with finance sees issued invoice');
select pg_temp.check((select count(*) from public.payments) = 1, 'guardian with finance sees payment');
select pg_temp.check((select count(*) from public.children) = 1, 'guardian sees own child only');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c2');
select pg_temp.check((select count(*) from public.invoices) = 0, 'guardian without finance sees no invoices');
select pg_temp.check((select count(*) from public.children) = 1, 'guardian without finance still sees child');
reset role;

-- 8. Issued invoice immutable; void without MFA rejected
do $$ begin
  update public.invoices set total_minor = 1 where id = '80000000-0000-0000-0000-0000000000a1';
  raise exception 'FAIL: issued invoice amount changed';
exception when raise_exception then raise notice 'PASS: issued invoice immutable (%)', sqlerrm;
end $$;
do $$ begin
  perform pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
  perform public.void_payment((select id from public.payments limit 1), 'DEMO wrong amount');
  raise exception 'FAIL: void without aal2 accepted';
exception when raise_exception then raise notice 'PASS: void requires MFA (%)', sqlerrm;
end $$;
reset role;

-- 9. Audit trail captured
select pg_temp.check((select count(*) from public.audit_log where entity_type = 'payments') >= 1, 'payment writes audited');

-- 10. Anonymous user sees no tenant data
set local role anon; select set_config('request.jwt.claim.sub', '', true);
select pg_temp.check((select count(*) from public.children) = 0, 'anon sees no children');
select pg_temp.check((select count(*) from public.listings) = 0, 'anon sees no unpublished listings');
reset role;

rollback;
