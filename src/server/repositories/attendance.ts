import "server-only";
import type { Tx } from "../db/client";

export interface RosterRow {
  childId: string;
  firstName: string;
  lastName: string;
  recordId: string | null;
  status: string | null;
  note: string | null;
  checkInAt: Date | null;
  checkOutAt: Date | null;
}

/**
 * The classroom, only if the caller may read its attendance register (classroom metadata alone is
 * visible to every member of the organization, which is not enough to open the register).
 */
export async function getClassroom(tx: Tx, classroomId: string) {
  const [row] = await tx<{ id: string; organizationId: string; branchId: string; name: string }[]>`
    select id, organization_id, branch_id, name from public.classrooms
    where id = ${classroomId} and private.has_classroom_perm(id, 'attendance.read')`;
  return row ?? null;
}

/** Children enrolled in the classroom on `date`, with that day's record if any (RLS-scoped). */
export async function roster(tx: Tx, classroomId: string, date: string) {
  return tx<RosterRow[]>`
    select c.id as child_id, c.first_name, c.last_name,
           a.id as record_id, a.status::text, a.note, a.check_in_at, a.check_out_at
    from public.enrollments e
    join public.children c on c.id = e.child_id
    left join public.attendance_records a on a.child_id = c.id and a.date = ${date}::date
    where e.classroom_id = ${classroomId}
      and e.status in ('active', 'paused')
      and e.starts_on <= ${date}::date and (e.ends_on is null or e.ends_on >= ${date}::date)
    order by c.first_name, c.last_name`;
}

/**
 * Upserts a day's attendance. RLS (attendance_staff_write) checks attendance.write on the
 * classroom; the guard trigger (2100) checks each child's enrollment covers the date.
 */
export async function upsertAttendance(tx: Tx, classroom: { id: string; organizationId: string; branchId: string },
                                       date: string, records: { childId: string; status: string; note?: string }[], actorId: string) {
  let n = 0;
  for (const r of records) {
    const res = await tx`
      insert into public.attendance_records (organization_id, branch_id, classroom_id, child_id, date, status, note,
                                             check_in_at, checked_in_by)
      values (${classroom.organizationId}, ${classroom.branchId}, ${classroom.id}, ${r.childId}, ${date}::date,
              ${r.status}::public.attendance_status, ${r.note ?? null},
              case when ${r.status} in ('present', 'late') then now() end,
              case when ${r.status} in ('present', 'late') then ${actorId}::uuid end)
      on conflict (child_id, date) do update set
        status = excluded.status,
        note = excluded.note,
        check_in_at = coalesce(attendance_records.check_in_at, excluded.check_in_at),
        checked_in_by = coalesce(attendance_records.checked_in_by, excluded.checked_in_by)
      where attendance_records.classroom_id = excluded.classroom_id`;
    n += res.count;
  }
  return n;
}
