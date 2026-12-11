import "server-only";
import type { Tx } from "../db/client";
import { likePattern, offsetOf, type Sort } from "../http/pagination";

export interface ChildRow {
  id: string;
  organizationId: string;
  branchId: string;
  firstName: string;
  lastName: string;
  patronymic: string | null;
  birthDate: string;
  gender: string | null;
  status: string;
  classroomId: string | null;
  classroomName: string | null;
  createdAt: Date;
}

export type ChildSortKey = "last_name" | "first_name" | "birth_date" | "created_at";

/**
 * Children visible to the caller in one organization. RLS restricts rows to staff with child.read
 * (branch- or classroom-scoped) and to linked guardians; the organization filter is a narrowing,
 * not the security boundary.
 */
export async function listChildren(tx: Tx, orgId: string, f: {
  page: number; pageSize: number; q?: string; status?: string; branchId?: string; classroomId?: string; sort: Sort<ChildSortKey>;
}) {
  const order = {
    last_name: tx`c.last_name`, first_name: tx`c.first_name`, birth_date: tx`c.birth_date`, created_at: tx`c.created_at`,
  }[f.sort.key];
  const dir = f.sort.dir === "desc" ? tx`desc nulls last` : tx`asc nulls last`;
  return tx<(ChildRow & { total: number })[]>`
    select c.id, c.organization_id, c.branch_id, c.first_name, c.last_name, c.patronymic,
           c.birth_date::text, c.gender, c.status::text,
           e.classroom_id, cl.name as classroom_name, c.created_at,
           count(*) over () as total
    from public.children c
    left join lateral (
      select en.classroom_id from public.enrollments en
      where en.child_id = c.id and en.status = 'active' order by en.starts_on desc limit 1
    ) e on true
    left join public.classrooms cl on cl.id = e.classroom_id
    where c.organization_id = ${orgId}
      ${f.status ? tx`and c.status = ${f.status}::public.child_status` : tx``}
      ${f.branchId ? tx`and c.branch_id = ${f.branchId}` : tx``}
      ${f.classroomId ? tx`and e.classroom_id = ${f.classroomId}` : tx``}
      ${f.q ? tx`and public.az_fold(c.first_name || ' ' || c.last_name || ' ' || coalesce(c.patronymic, ''))
                  like public.az_fold(${likePattern(f.q)})` : tx``}
    order by ${order} ${dir}, c.id
    limit ${f.pageSize} offset ${offsetOf(f.page, f.pageSize)}`;
}

export async function getChild(tx: Tx, childId: string) {
  const [child] = await tx<ChildRow[]>`
    select c.id, c.organization_id, c.branch_id, c.first_name, c.last_name, c.patronymic, c.birth_date::text,
           c.gender, c.status::text, null::uuid as classroom_id, null::text as classroom_name, c.created_at
    from public.children c where c.id = ${childId}`;
  if (!child) return null;
  const guardians = await tx<{ guardianId: string; fullName: string; relationship: string | null; isPrimary: boolean;
                               isLegalGuardian: boolean; canPickup: boolean; phone: string | null }[]>`
    select g.id as guardian_id, g.full_name, cg.relationship, cg.is_primary, cg.is_legal_guardian, cg.can_pickup, g.phone
    from public.child_guardians cg join public.guardians g on g.id = cg.guardian_id
    where cg.child_id = ${childId} and cg.is_active order by cg.is_primary desc, g.full_name`;
  const enrollments = await tx<{ id: string; classroomId: string; classroomName: string | null; status: string;
                                 startsOn: string; endsOn: string | null }[]>`
    select e.id, e.classroom_id, cl.name as classroom_name, e.status::text, e.starts_on::text, e.ends_on::text
    from public.enrollments e left join public.classrooms cl on cl.id = e.classroom_id
    where e.child_id = ${childId} order by e.starts_on desc`;
  return { ...child, guardians, enrollments };
}

export async function insertChild(tx: Tx, orgId: string, input: {
  branchId: string; firstName: string; lastName: string; patronymic?: string; birthDate: string; gender?: string; status: string;
}) {
  // RLS (children_insert) requires child.manage on the branch; the composite FK ties branch to org.
  // No RETURNING: the row may not be readable by the inserter under the select policies' scope.
  const id = crypto.randomUUID();
  await tx`
    insert into public.children (id, organization_id, branch_id, first_name, last_name, patronymic, birth_date, gender, status)
    values (${id}, ${orgId}, ${input.branchId}, ${input.firstName}, ${input.lastName}, ${input.patronymic ?? null},
            ${input.birthDate}, ${input.gender ?? null}, ${input.status}::public.child_status)`;
  return id;
}

export async function updateChild(tx: Tx, childId: string, input: {
  firstName?: string; lastName?: string; patronymic?: string; birthDate?: string; gender?: string; status?: string;
}) {
  const res = await tx`
    update public.children set
      first_name = coalesce(${input.firstName ?? null}, first_name),
      last_name  = coalesce(${input.lastName ?? null}, last_name),
      patronymic = coalesce(${input.patronymic ?? null}, patronymic),
      birth_date = coalesce(${input.birthDate ?? null}::date, birth_date),
      gender     = coalesce(${input.gender ?? null}, gender),
      status     = coalesce(${input.status ?? null}::public.child_status, status)
    where id = ${childId}`;
  return res.count;
}

export async function enrollChild(tx: Tx, childId: string, input: { classroomId: string; feePlanId?: string; startsOn: string }) {
  const [row] = await tx<{ id: string; status: string; startsOn: string }[]>`
    select id, status::text, starts_on::text
    from public.enroll_child(${childId}, ${input.classroomId}, ${input.feePlanId ?? null}, ${input.startsOn})`;
  return row!;
}

export async function archive(tx: Tx, table: "children" | "guardians" | "classrooms", id: string, reason?: string) {
  await tx`select public.soft_delete_record(${table}, ${id}, ${reason ?? null})`;
}
