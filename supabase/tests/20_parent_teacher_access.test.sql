-- Guardians see only children linked to them (with per-child capabilities); teachers see only
-- their own classrooms; assistants are read-mostly; unaffiliated users see nothing.
begin;
\ir harness/fixtures.sql

insert into public.daily_reports (organization_id, branch_id, classroom_id, child_id, date, status, summary) values
 ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1','50000000-0000-0000-0000-0000000000a1','2026-12-09','published','DEMO published'),
 ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1','50000000-0000-0000-0000-0000000000a1','2026-12-10','draft','DEMO draft'),
 ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a2','50000000-0000-0000-0000-0000000000a2','2026-12-09','published','DEMO other child');
insert into public.development_observations (organization_id, child_id, kind, body, visibility, observed_on) values
 ('10000000-0000-0000-0000-00000000000a','50000000-0000-0000-0000-0000000000a1','observation','DEMO shared','guardians','2026-12-01'),
 ('10000000-0000-0000-0000-00000000000a','50000000-0000-0000-0000-0000000000a1','observation','DEMO internal note','internal','2026-12-01');
insert into public.child_health (child_id, organization_id) values
 ('50000000-0000-0000-0000-0000000000a1','10000000-0000-0000-0000-00000000000a'),
 ('50000000-0000-0000-0000-0000000000a2','10000000-0000-0000-0000-00000000000a');
insert into public.lesson_schedules (organization_id, branch_id, classroom_id, subject_id, teacher_id, weekday, starts_at, ends_at, valid_from) values
 ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1','53000000-0000-0000-0000-0000000000a1','52000000-0000-0000-0000-0000000000a2', 1, '09:00','09:30','2026-09-01');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
create temp table inv on commit drop as select (public.create_draft_invoice('50000000-0000-0000-0000-0000000000a1')).id as id;
select public.add_invoice_line((select id from inv), 'tuition', 'DEMO tuition', 1, 40000);
select public.issue_invoice((select id from inv));
create temp table draft on commit drop as select (public.create_draft_invoice('50000000-0000-0000-0000-0000000000a1')).id as id;
reset role;

-- ---- Mother: legal guardian of child 1 and child 3, with finance access -----------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check((select array_agg(id order by id) from public.children)
  = array['50000000-0000-0000-0000-0000000000a1','50000000-0000-0000-0000-0000000000a3']::uuid[], 'mother sees exactly her two children');
select pg_temp.check((select count(*) from public.daily_reports) = 1, 'mother sees only the published report of her child');
select pg_temp.check((select count(*) from public.development_observations) = 1, 'mother sees guardian-visible observations only');
select pg_temp.check((select count(*) from public.invoices) = 1, 'mother sees the issued invoice, not the draft');
select pg_temp.check((select display_status from public.v_invoice_status where id = (select id from inv)) = 'open',
  'mother sees the derived status of her child''s invoice');
select pg_temp.check((select count(*) from public.child_health) = 1, 'mother sees health record of her child only');
select pg_temp.check((select count(*) from public.lesson_schedules) = 1, 'mother sees the timetable of her child''s classroom');
select pg_temp.check((select outstanding_minor from public.v_child_balances where child_id = '50000000-0000-0000-0000-0000000000a1') = 40000,
  'mother sees the outstanding balance');
select pg_temp.check(pg_temp.affected($$update public.daily_reports set summary = 'x'$$) = 0, 'mother cannot edit reports');
select pg_temp.check(pg_temp.affected($$update public.children set first_name = 'X'$$) = 0, 'mother cannot edit child records');
select pg_temp.throws($$select public.issue_invoice('00000000-0000-0000-0000-000000000000')$$, 'BH_', 'mother cannot issue invoices');
reset role;

-- ---- Grandmother: linked to child 1, no finance permission -----------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c2');
select pg_temp.check((select count(*) from public.children) = 1, 'grandmother sees only child 1');
select pg_temp.check((select count(*) from public.invoices) = 0, 'grandmother sees no invoices');
select pg_temp.check((select count(*) from public.v_child_balances) = 0, 'grandmother sees no balance rows');
select pg_temp.check((select count(*) from public.payments) = 0, 'grandmother sees no payments');
select pg_temp.throws($$select public.report_payment('50000000-0000-0000-0000-0000000000a1','70000000-0000-0000-0000-0000000000a1',100,current_date,'x')$$,
  'BH_FORBIDDEN', 'grandmother cannot report a payment');
reset role;

-- ---- Teacher 1: classroom 1 (children 1 and 3) ------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select pg_temp.check((select array_agg(id order by id) from public.children)
  = array['50000000-0000-0000-0000-0000000000a1','50000000-0000-0000-0000-0000000000a3']::uuid[], 'teacher 1 sees only classroom 1 children');
select pg_temp.check((select count(*) from public.daily_reports where classroom_id = '40000000-0000-0000-0000-0000000000a2') = 0, 'teacher 1 sees no classroom 2 reports');
select pg_temp.check((select count(*) from public.child_health) = 1, 'teacher 1 sees health data of own classroom only');
select pg_temp.check((select count(*) from public.development_observations) = 2, 'teacher 1 sees internal observations of own children');
select pg_temp.check((select count(*) from public.invoices) = 0, 'teacher sees no invoices');
select pg_temp.check((select count(*) from public.v_child_balances) = 0, 'teacher sees no balance rows');
select pg_temp.check((select count(*) from public.payments) = 0, 'teacher sees no payments');
select pg_temp.check((select count(*) from public.guardians where id = '60000000-0000-0000-0000-0000000000c1') = 1, 'teacher sees guardians of own children');
select pg_temp.check((select count(*) from public.teachers) = 1, 'teacher sees own teacher profile only (no staff.read)');
insert into public.attendance_records (organization_id, branch_id, classroom_id, child_id, date, status)
values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1','50000000-0000-0000-0000-0000000000a1','2026-12-09','present');
select pg_temp.check(true, 'teacher 1 takes attendance in own classroom');
select pg_temp.throws($$insert into public.attendance_records (organization_id, branch_id, classroom_id, child_id, date, status)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a2','50000000-0000-0000-0000-0000000000a2','2026-12-09','present')$$,
  '42501', 'teacher 1 cannot take attendance in classroom 2');
select pg_temp.throws($$insert into public.attendance_records (organization_id, branch_id, classroom_id, child_id, date, status)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1','50000000-0000-0000-0000-0000000000a2','2026-12-09','present')$$,
  'BH_CHILD_NOT_IN_CLASSROOM', 'teacher 1 cannot record a room-2 child under room 1');
select pg_temp.throws($$insert into public.attendance_records (organization_id, branch_id, classroom_id, child_id, date, status)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1','50000000-0000-0000-0000-0000000000a3','2026-08-15','present')$$,
  'BH_CHILD_NOT_IN_CLASSROOM', 'no attendance before the enrollment starts');
select pg_temp.throws($$insert into public.attendance_records (organization_id, branch_id, classroom_id, child_id, date, status)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1','50000000-0000-0000-0000-0000000000a3', current_date + 30,'present')$$,
  'BH_DATE_IN_FUTURE', 'no attendance in the future');
select pg_temp.check(public.generate_lessons('40000000-0000-0000-0000-0000000000a1', '2026-12-07', '2026-12-20') = 2, 'teacher generates own classroom lessons from the timetable');
select pg_temp.check(public.generate_lessons('40000000-0000-0000-0000-0000000000a1', '2026-12-07', '2026-12-20') = 0, 'lesson generation is idempotent');
select pg_temp.throws($$select public.generate_lessons('40000000-0000-0000-0000-0000000000a2', '2026-12-07', '2026-12-20')$$, 'BH_FORBIDDEN', 'teacher 1 cannot plan classroom 2');
select pg_temp.throws($$insert into public.lesson_schedules (organization_id, branch_id, classroom_id, subject_id, weekday, starts_at, ends_at, valid_from)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1','53000000-0000-0000-0000-0000000000a1',2,'10:00','10:30','2026-09-01')$$,
  '42501', 'teacher cannot edit the timetable (curriculum.manage)');
select pg_temp.throws($$select public.create_draft_invoice('50000000-0000-0000-0000-0000000000a1')$$, 'BH_FORBIDDEN', 'teacher cannot draft invoices');
reset role;

-- ---- Teacher 2: classroom 2 only ---------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select pg_temp.check((select array_agg(id) from public.children) = array['50000000-0000-0000-0000-0000000000a2']::uuid[], 'teacher 2 sees only classroom 2 child');
select pg_temp.check((select count(*) from public.lessons) = 0, 'teacher 2 sees no classroom 1 lessons');
reset role;

-- ---- Assistant in classroom 1: reads, cannot write lessons -----------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a7');
select pg_temp.check((select count(*) from public.lessons) = 2, 'assistant reads classroom 1 lessons');
select pg_temp.check(pg_temp.affected($$update public.lessons set topic = 'x'$$) = 0, 'assistant cannot edit lessons');
reset role;

-- ---- Owner: everything in A; admissions: no finance -------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check((select count(*) from public.children) = 3, 'owner sees all A children');
select pg_temp.check((select count(*) from public.invoices) = 2, 'owner sees drafts and issued invoices');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
select pg_temp.check((select count(*) from public.invoices) = 0, 'admissions sees no invoices');
select pg_temp.check((select count(*) from public.child_health) = 0, 'admissions sees no health data');
reset role;

-- ---- Unaffiliated verified user and unverified user ------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
select pg_temp.check((select count(*) from public.children) + (select count(*) from public.guardians)
                     + (select count(*) from public.invoices) + (select count(*) from public.organizations) = 0, 'stranger sees no tenant data');
reset role;

-- ---- Platform admin: separate privilege, no implied tenant data access -------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
select pg_temp.check((select count(*) from public.organizations) = 2, 'platform admin sees organizations');
select pg_temp.check((select count(*) from public.children) = 0, 'platform admin does not see children');
select pg_temp.check((select count(*) from public.invoices) = 0, 'platform admin does not see invoices');
reset role;

rollback;
