-- =============================================================================
-- Presora 2100 — attendance integrity.
--
-- attendance_staff_write only checks the caller's permission on the row's classroom. Without
-- this guard a teacher of room 1 could write (and then read) a record for a child of another
-- classroom by labelling it with room 1. Records must match an enrollment of that child in
-- that classroom that covers the date, and organization/branch must be the classroom's.
-- =============================================================================
create or replace function private.guard_attendance() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c public.classrooms;
begin
  select * into c from public.classrooms where id = new.classroom_id;
  if c.id is null or c.organization_id <> new.organization_id or c.branch_id <> new.branch_id then
    raise exception using errcode = 'P0001', message = 'BH_VALIDATION', detail = 'classroom does not match organization/branch';
  end if;
  if not exists (select 1 from public.enrollments e
                 where e.child_id = new.child_id and e.classroom_id = new.classroom_id
                   and e.status in ('active','paused','ended')
                   and e.starts_on <= new.date and (e.ends_on is null or e.ends_on >= new.date)) then
    raise exception using errcode = 'P0001', message = 'BH_CHILD_NOT_IN_CLASSROOM';
  end if;
  if new.date > private.branch_today(new.branch_id) then
    raise exception using errcode = 'P0001', message = 'BH_DATE_IN_FUTURE';
  end if;
  return new;
end $$;

create trigger guard_attendance before insert or update of child_id, classroom_id, organization_id, branch_id, date
  on public.attendance_records for each row execute function private.guard_attendance();
