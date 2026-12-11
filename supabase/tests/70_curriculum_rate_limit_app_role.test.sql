-- Timetable integrity, lesson generation, soft deletion, rate limiting and the app server's DB role.
begin;
\ir harness/fixtures.sql

-- ---- Timetable: no double booking --------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');   -- owner A (curriculum.manage)
create temp table s1 on commit drop as
with x as (
  insert into public.lesson_schedules (organization_id, branch_id, classroom_id, subject_id, teacher_id, weekday, starts_at, ends_at, valid_from)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1',
          '53000000-0000-0000-0000-0000000000a1','52000000-0000-0000-0000-0000000000a2', 1, '09:00', '10:00', '2026-09-01')
  returning id)
select id from x;
select pg_temp.check((select count(*) from s1) = 1, 'owner creates a weekly lesson slot');
select pg_temp.throws($$insert into public.lesson_schedules (organization_id, branch_id, classroom_id, subject_id, weekday, starts_at, ends_at, valid_from)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1',
          '53000000-0000-0000-0000-0000000000a1', 1, '09:30', '10:30', '2026-10-01')$$, '23P01', 'classroom cannot be double-booked');
select pg_temp.throws($$insert into public.lesson_schedules (organization_id, branch_id, classroom_id, subject_id, teacher_id, weekday, starts_at, ends_at, valid_from)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a2',
          '53000000-0000-0000-0000-0000000000a1','52000000-0000-0000-0000-0000000000a2', 1, '09:15', '09:45', '2026-09-01')$$, '23P01', 'teacher cannot be in two rooms at once');
select pg_temp.check(pg_temp.affected($$insert into public.lesson_schedules (organization_id, branch_id, classroom_id, subject_id, teacher_id, weekday, starts_at, ends_at, valid_from)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1',
          '53000000-0000-0000-0000-0000000000a1','52000000-0000-0000-0000-0000000000a2', 1, '10:00', '11:00', '2026-09-01')$$) = 1,
  'back-to-back slots are allowed (half-open ranges)');
select pg_temp.check(pg_temp.affected($$insert into public.lesson_schedules (organization_id, branch_id, classroom_id, subject_id, weekday, starts_at, ends_at, valid_from)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1',
          '53000000-0000-0000-0000-0000000000a1', 2, '09:00', '10:00', '2026-09-01')$$) = 1, 'same time on another weekday is allowed');
select pg_temp.throws($$insert into public.lesson_schedules (organization_id, branch_id, classroom_id, subject_id, weekday, starts_at, ends_at, valid_from)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1',
          '53000000-0000-0000-0000-0000000000a1', 3, '10:00', '09:00', '2026-09-01')$$, '23514', 'slot must end after it starts');
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');   -- teacher: no curriculum.manage
select pg_temp.throws($$insert into public.lesson_schedules (organization_id, branch_id, classroom_id, subject_id, weekday, starts_at, ends_at, valid_from)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1',
          '53000000-0000-0000-0000-0000000000a1', 4, '09:00', '10:00', '2026-09-01')$$, '42501', 'teacher cannot edit the timetable');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');   -- owner B
select pg_temp.throws($$insert into public.lesson_schedules (organization_id, branch_id, classroom_id, subject_id, weekday, starts_at, ends_at, valid_from)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1',
          '53000000-0000-0000-0000-0000000000a1', 4, '09:00', '10:00', '2026-09-01')$$, '42501', 'other tenant cannot write A''s timetable');
select pg_temp.throws($$insert into public.lesson_schedules (organization_id, branch_id, classroom_id, subject_id, weekday, starts_at, ends_at, valid_from)
  values ('10000000-0000-0000-0000-00000000000b','20000000-0000-0000-0000-00000000000b','40000000-0000-0000-0000-0000000000a1',
          '53000000-0000-0000-0000-0000000000b1', 4, '09:00', '10:00', '2026-09-01')$$, '23503', 'composite FK refuses A''s classroom under B''s org id');
select pg_temp.check((select count(*) from public.lesson_schedules) = 0, 'B sees none of A''s timetable');
reset role;

-- ---- Lesson generation ---------------------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');   -- room-1 teacher (lesson.write)
-- 2026-09-07 .. 2026-09-20: two Mondays (3 Monday slots incl. 10:00) + two Tuesdays
select pg_temp.check(public.generate_lessons('40000000-0000-0000-0000-0000000000a1', '2026-09-07', '2026-09-20') = 6,
  'generates one lesson per slot per matching day');
select pg_temp.check(public.generate_lessons('40000000-0000-0000-0000-0000000000a1', '2026-09-07', '2026-09-20') = 0,
  'generation is idempotent');
select pg_temp.throws($$select public.generate_lessons('40000000-0000-0000-0000-0000000000a1', '2026-09-01', '2027-01-01')$$,
  'BH_RANGE_INVALID', 'generation range is bounded');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');   -- room-2 teacher
select pg_temp.throws($$select public.generate_lessons('40000000-0000-0000-0000-0000000000a1', '2026-09-07', '2026-09-20')$$,
  'BH_FORBIDDEN', 'teacher of another classroom cannot generate lessons');
select pg_temp.check((select count(*) from public.lessons where classroom_id = '40000000-0000-0000-0000-0000000000a1') = 0,
  'teacher of another classroom sees no lessons of room 1');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select pg_temp.throws($$select public.generate_lessons('40000000-0000-0000-0000-0000000000a1', '2026-09-07', '2026-09-20')$$,
  'BH_FORBIDDEN', 'other tenant cannot generate lessons');
reset role;

-- guardians: see the timetable of their child's classroom, lessons only when shared
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check((select count(*) from public.lesson_schedules where classroom_id = '40000000-0000-0000-0000-0000000000a1') = 3,
  'guardian sees their child''s classroom timetable');
select pg_temp.check((select count(*) from public.lessons) = 0, 'internal lessons are not shown to guardians');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select pg_temp.check(pg_temp.affected($$update public.lessons set visibility = 'guardians', topic = 'DEMO colours'
  where classroom_id = '40000000-0000-0000-0000-0000000000a1' and date = '2026-09-07' and starts_at = '09:00'$$) = 1,
  'teacher shares one lesson with guardians');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check((select count(*) from public.lessons) = 1, 'guardian sees the shared lesson');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check((select count(*) from public.lesson_schedules) = 0 and (select count(*) from public.lessons) = 0,
  'guardian in another org sees no timetable or lessons');
reset role;

-- ---- Soft deletion -----------------------------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select pg_temp.throws($$delete from public.lesson_schedules where id = (select id from s1)$$, 'BH_', 'timetable rows cannot be hard-deleted');
select pg_temp.throws($$update public.lesson_schedules set deleted_at = now() where id = (select id from s1)$$, '42501',
  'plain client UPDATE cannot archive (must use the audited RPC)');
select public.soft_delete_record('lesson_schedules', (select id from s1), 'DEMO timetable change');
select public.soft_delete_record('lesson_schedules', (select id from s1));   -- idempotent
select pg_temp.check(not exists (select 1 from public.lesson_schedules where id = (select id from s1)), 'soft-deleted slot is hidden');
select pg_temp.check(pg_temp.affected($$insert into public.lesson_schedules (organization_id, branch_id, classroom_id, subject_id, weekday, starts_at, ends_at, valid_from)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1',
          '53000000-0000-0000-0000-0000000000a1', 1, '09:00', '10:00', '2026-09-01')$$) = 1,
  'a soft-deleted slot no longer blocks the time');
select pg_temp.check(pg_temp.affected($$delete from public.children where id = '50000000-0000-0000-0000-0000000000a1'$$) = 0,
  'children: no client DELETE policy (0 rows)');
select public.soft_delete_record('subjects', '53000000-0000-0000-0000-0000000000a1');
select pg_temp.check((select count(*) from public.subjects where id = '53000000-0000-0000-0000-0000000000a1') = 0, 'archived subject is hidden');
select pg_temp.throws($$select public.soft_delete_record('pg_authid', gen_random_uuid())$$, 'BH_VALIDATION', 'archiving is limited to an allow-list of tables');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select pg_temp.throws($$select public.soft_delete_record('children', '50000000-0000-0000-0000-0000000000a1')$$, 'BH_FORBIDDEN', 'teacher cannot archive a child');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select pg_temp.throws($$select public.soft_delete_record('children', '50000000-0000-0000-0000-0000000000a1')$$, 'BH_NOT_FOUND', 'other tenant gets not-found, not forbidden');
reset role;
select pg_temp.check((select count(*) from public.audit_log where action = 'lesson_schedules.archived') = 1, 'archiving is audited once');
select pg_temp.throws($$delete from public.children where id = '50000000-0000-0000-0000-0000000000a1'$$, 'BH_',
  'children cannot be hard-deleted even by a privileged role (trigger)');
select pg_temp.check((select deleted_at is not null from public.subjects where id = '53000000-0000-0000-0000-0000000000a1'),
  'archived subject row is retained for history');

-- ---- Rate limiting -----------------------------------------------------------------------------------
set role presora_app;
select pg_temp.check((select allowed and remaining = 1 from private.rate_limit_hit('test:ip:198.51.100.7', 2, 60)), 'rate limit: first hit allowed');
select pg_temp.check((select allowed and remaining = 0 from private.rate_limit_hit('test:ip:198.51.100.7', 2, 60)), 'rate limit: second hit allowed');
select pg_temp.check((select not allowed and retry_after_seconds between 1 and 60 from private.rate_limit_hit('test:ip:198.51.100.7', 2, 60)),
  'rate limit: third hit refused with retry-after');
select pg_temp.check((select allowed from private.rate_limit_hit('test:ip:198.51.100.8', 2, 60)), 'rate limit keys are independent');
select pg_temp.throws($$select * from private.rate_limits$$, '42501', 'app role cannot read the counters table directly');
reset role;
update private.rate_limits set window_started_at = now() - interval '61 seconds' where key = 'test:ip:198.51.100.7';
set role presora_app;
select pg_temp.check((select allowed and remaining = 1 from private.rate_limit_hit('test:ip:198.51.100.7', 2, 60)), 'rate limit: a new window resets the count');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
select pg_temp.throws($$select * from private.rate_limit_hit('x', 1, 1)$$, '42501', 'clients cannot call the rate limiter');
reset role;

-- ---- The application server's role ------------------------------------------------------------------
select pg_temp.check((select rolcanlogin and not rolbypassrls and not rolinherit and not rolsuper from pg_roles where rolname = 'presora_app'),
  'presora_app: login, no BYPASSRLS, NOINHERIT, not superuser');
set role presora_app;
select pg_temp.throws($$select count(*) from public.children$$, '42501', 'presora_app has no direct table privileges');
reset role;
-- (SET ROLE is checked against the session user, the test superuser here, so check membership instead)
select pg_temp.check(not pg_has_role('presora_app', 'service_role', 'MEMBER') and not pg_has_role('presora_app', 'postgres', 'MEMBER'),
  'presora_app cannot become service_role or a superuser');
select pg_temp.check(pg_has_role('presora_app', 'authenticated', 'MEMBER') and pg_has_role('presora_app', 'anon', 'MEMBER'),
  'presora_app can switch to anon / authenticated');
set role presora_app;
-- what the server does per request: SET LOCAL ROLE authenticated + verified claims => RLS applies
select set_config('request.jwt.claims', json_build_object('sub','00000000-0000-0000-0000-0000000000b1','role','authenticated')::text, true),
       set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
set role authenticated;
select pg_temp.check((select count(*) from public.children) = 1, 'via presora_app -> authenticated, owner B sees only B''s child');
reset role;
set role presora_app;
select set_config('request.jwt.claims', '{"role":"anon"}', true), set_config('request.jwt.claim.sub', '', true);
set role anon;
select pg_temp.check((select count(*) from public.children) = 0, 'via presora_app -> anon, no children');
reset role;

rollback;
