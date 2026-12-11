-- =============================================================================
-- Presora 1300 — teachers, subjects, lesson schedules, lessons; soft deletion.
-- Entity name mapping to the backend brief (approved names are kept, see docs/11-backend.md):
--   classroom_members -> classroom_staff, attendance -> attendance_records,
--   development_records -> development_observations, meal_plans -> menus,
--   invoice_items -> invoice_lines, subscription_plans -> plans, audit_logs -> audit_log.
-- =============================================================================

insert into public.permissions (key, description) values
 ('curriculum.manage', 'Manage subjects and the weekly lesson timetable');
insert into public.role_permissions (role, permission) values
 ('owner','curriculum.manage'), ('admin','curriculum.manage'), ('branch_manager','curriculum.manage');

-- -----------------------------------------------------------------------------
-- Teachers: employment profile of a staff member. A teacher may exist before the
-- person accepts an invitation (member_id null until then).
-- -----------------------------------------------------------------------------
create type public.employment_status as enum ('active','on_leave','left');

create table public.teachers (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations(id) on delete cascade,
  branch_id         uuid not null,
  member_id         uuid,
  full_name         text not null check (length(trim(full_name)) between 2 and 120),
  email             citext,
  phone             text check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$'),
  position          text not null default 'teacher',
  qualifications    jsonb not null default '[]'::jsonb,   -- [{title, institution, year}], self-declared
  bio               jsonb not null default '{}'::jsonb,
  photo_path        text,
  hired_on          date,
  employment_status public.employment_status not null default 'active',
  -- the teacher's own opt-in to appear on the public listing; never set by default
  public_profile_consent_at timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz,
  foreign key (branch_id, organization_id) references public.branches(id, organization_id),
  foreign key (member_id, organization_id) references public.organization_members(id, organization_id) on delete set null (member_id),
  unique (id, organization_id)
);
create unique index teachers_member_unique on public.teachers (member_id) where member_id is not null and deleted_at is null;
create index on public.teachers (organization_id, branch_id) where deleted_at is null;

-- -----------------------------------------------------------------------------
-- Subjects (organization curriculum catalogue)
-- -----------------------------------------------------------------------------
create table public.subjects (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code            text not null check (code ~ '^[A-Z0-9_-]{2,16}$'),
  name            jsonb not null check (private.has_az(name)),
  description     jsonb not null default '{}'::jsonb,
  age_min_months  int check (age_min_months between 0 and 96),
  age_max_months  int check (age_max_months between 0 and 96),
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz,
  unique (id, organization_id),
  check (age_max_months is null or age_min_months is null or age_max_months >= age_min_months)
);
create unique index subjects_code_unique on public.subjects (organization_id, code) where deleted_at is null;

-- -----------------------------------------------------------------------------
-- Weekly timetable and concrete lessons
-- -----------------------------------------------------------------------------
create type public.timerange as range (subtype = time);
create type public.lesson_status as enum ('planned','held','cancelled');

create table public.lesson_schedules (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  branch_id       uuid not null,
  classroom_id    uuid not null,
  subject_id      uuid not null,
  teacher_id      uuid,
  weekday         smallint not null check (weekday between 1 and 7),   -- ISO: 1 = Monday
  starts_at       time not null,
  ends_at         time not null,
  valid_from      date not null,
  valid_to        date,
  room            text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz,
  foreign key (classroom_id, organization_id) references public.classrooms(id, organization_id),
  foreign key (subject_id, organization_id)   references public.subjects(id, organization_id),
  foreign key (teacher_id, organization_id)   references public.teachers(id, organization_id),
  foreign key (branch_id, organization_id)    references public.branches(id, organization_id),
  check (ends_at > starts_at),
  check (valid_to is null or valid_to >= valid_from),
  constraint no_classroom_double_booking exclude using gist (
    classroom_id with =, weekday with =,
    public.timerange(starts_at, ends_at) with &&,
    daterange(valid_from, valid_to, '[]') with &&
  ) where (deleted_at is null),
  constraint no_teacher_double_booking exclude using gist (
    teacher_id with =, weekday with =,
    public.timerange(starts_at, ends_at) with &&,
    daterange(valid_from, valid_to, '[]') with &&
  ) where (deleted_at is null and teacher_id is not null)
);
create index on public.lesson_schedules (classroom_id) where deleted_at is null;

create table public.lessons (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  branch_id       uuid not null,
  classroom_id    uuid not null,
  subject_id      uuid not null,
  schedule_id     uuid references public.lesson_schedules(id),
  teacher_id      uuid,
  lesson_plan_id  uuid references public.lesson_plans(id),
  date            date not null,
  starts_at       time not null,
  ends_at         time not null,
  status          public.lesson_status not null default 'planned',
  topic           text,
  notes           text,
  cancel_reason   text,
  visibility      public.visibility not null default 'internal',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz,
  foreign key (classroom_id, organization_id) references public.classrooms(id, organization_id),
  foreign key (subject_id, organization_id)   references public.subjects(id, organization_id),
  foreign key (teacher_id, organization_id)   references public.teachers(id, organization_id),
  foreign key (branch_id, organization_id)    references public.branches(id, organization_id),
  check (ends_at > starts_at),
  check (status <> 'cancelled' or cancel_reason is not null)
);
create unique index lessons_schedule_date on public.lessons (schedule_id, date) where schedule_id is not null;
create index on public.lessons (classroom_id, date) where deleted_at is null;

-- Materialise lessons from the timetable for a date range (idempotent).
create or replace function public.generate_lessons(p_classroom uuid, p_from date, p_to date)
returns int language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_branch uuid; v_n int;
begin
  select organization_id, branch_id into v_org, v_branch from public.classrooms where id = p_classroom;
  if v_org is null then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  if not private.has_classroom_perm(p_classroom, 'lesson.write') then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  if p_to < p_from or p_to - p_from > 92 then
    raise exception using errcode = 'P0001', message = 'BH_RANGE_INVALID';
  end if;
  insert into public.lessons (organization_id, branch_id, classroom_id, subject_id, schedule_id, teacher_id,
                              date, starts_at, ends_at)
  select s.organization_id, s.branch_id, s.classroom_id, s.subject_id, s.id, s.teacher_id, d::date, s.starts_at, s.ends_at
  from public.lesson_schedules s
  cross join generate_series(p_from, p_to, interval '1 day') d
  where s.classroom_id = p_classroom and s.deleted_at is null
    and extract(isodow from d) = s.weekday
    and d::date >= s.valid_from and (s.valid_to is null or d::date <= s.valid_to)
  on conflict (schedule_id, date) where schedule_id is not null do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- -----------------------------------------------------------------------------
-- Soft deletion for records that must stay referenceable (history, audit, finance)
-- -----------------------------------------------------------------------------
alter table public.guardians     add column deleted_at timestamptz;
alter table public.classrooms    add column deleted_at timestamptz;
alter table public.announcements add column deleted_at timestamptz;
alter table public.fee_plans     add column deleted_at timestamptz;
alter table public.discounts     add column deleted_at timestamptz;
alter table public.children      add column deleted_at timestamptz;   -- erasure requests: row anonymised by job, kept for finance links

-- Hard deletes are refused where history matters; clients set deleted_at instead.
do $$
declare t text;
begin
  foreach t in array array['children','guardians','teachers','classrooms','subjects','lesson_schedules','lessons',
                           'fee_plans','discounts','enrollments','attendance_records','daily_reports',
                           'development_observations','reviews'] loop
    execute format('create trigger no_delete before delete on public.%I for each row execute function private.block_delete()', t);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['teachers','subjects','lesson_schedules','lessons'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
  -- Soft-deleted rows are invisible to API clients (restrictive: ANDed with every permissive policy).
  foreach t in array array['teachers','subjects','lesson_schedules','lessons','guardians','classrooms',
                           'announcements','fee_plans','discounts','children'] loop
    execute format('create policy not_deleted on public.%I as restrictive for select to authenticated, anon using (deleted_at is null)', t);
  end loop;
end $$;
create policy messages_not_deleted on public.messages as restrictive for select to authenticated using (deleted_at is null);

-- Teachers: colleagues with staff.read; the teacher themself; managers write.
create policy teachers_staff_read on public.teachers for select to authenticated
  using ((select private.has_perm(organization_id, 'staff.read', branch_id))
         or exists (select 1 from public.organization_members m
                    where m.id = member_id and m.user_id = (select auth.uid()) and m.status = 'active'));
create policy teachers_manage on public.teachers for all to authenticated
  using ((select private.has_perm(organization_id, 'staff.manage', branch_id)))
  with check ((select private.has_perm(organization_id, 'staff.manage', branch_id)));

create policy subjects_read on public.subjects for select to authenticated
  using ((select private.is_org_member(organization_id)));
create policy subjects_manage on public.subjects for all to authenticated
  using ((select private.has_perm(organization_id, 'curriculum.manage')))
  with check ((select private.has_perm(organization_id, 'curriculum.manage')));

create policy schedules_read on public.lesson_schedules for select to authenticated
  using ((select private.has_classroom_perm(classroom_id, 'lesson.read'))
         or exists (select 1 from public.enrollments e where e.classroom_id = lesson_schedules.classroom_id
                    and e.status = 'active' and (select private.guardian_can(e.child_id, 'view'))));
create policy schedules_manage on public.lesson_schedules for all to authenticated
  using ((select private.has_perm(organization_id, 'curriculum.manage', branch_id)))
  with check ((select private.has_perm(organization_id, 'curriculum.manage', branch_id)));

create policy lessons_staff_read on public.lessons for select to authenticated
  using ((select private.has_classroom_perm(classroom_id, 'lesson.read')));
create policy lessons_staff_write on public.lessons for update to authenticated
  using ((select private.has_classroom_perm(classroom_id, 'lesson.write')))
  with check ((select private.has_classroom_perm(classroom_id, 'lesson.write')));
create policy lessons_staff_insert on public.lessons for insert to authenticated
  with check ((select private.has_classroom_perm(classroom_id, 'lesson.write')));
create policy lessons_guardian_read on public.lessons for select to authenticated
  using (visibility = 'guardians' and exists (
    select 1 from public.enrollments e where e.classroom_id = lessons.classroom_id and e.status = 'active'
      and (select private.guardian_can(e.child_id, 'reports'))));

-- Public teacher cards: only teachers who opted in, of published listings, minimal fields.
create view public.v_public_teachers with (security_barrier = true) as
select t.id, l.slug as listing_slug, t.full_name, t.position, t.bio, t.qualifications
from public.teachers t
join public.listings l on l.branch_id = t.branch_id and l.status = 'published'
where t.deleted_at is null and t.employment_status = 'active' and t.public_profile_consent_at is not null;
revoke all on public.v_public_teachers from public, anon, authenticated;
grant select on public.v_public_teachers to anon, authenticated;

-- updated_at + audit
do $$
declare t text;
begin
  foreach t in array array['teachers','subjects','lesson_schedules','lessons'] loop
    execute format('create trigger touch before update on public.%I for each row execute function private.touch_updated_at()', t);
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function private.audit_row()', t);
  end loop;
  foreach t in array array['guardians','classrooms','announcements'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function private.audit_row()', t);
  end loop;
end $$;

revoke execute on function public.generate_lessons(uuid, date, date) from public, anon;
grant execute on function public.generate_lessons(uuid, date, date) to authenticated;
