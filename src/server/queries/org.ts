import "server-only";
import type { Tx } from "../db/client";

/*
 * Read models for the kindergarten workspace. Every query runs under RLS as the signed-in member;
 * the organization filter narrows, the policies decide. Nothing here grants access.
 */

const NAV_PERMS = [
  "child.read", "classroom.manage", "attendance.read", "attendance.write", "daily_report.read", "daily_report.write",
  "lesson.read", "lesson.write", "development.write", "finance.read", "finance.invoice.manage", "finance.invoice.issue",
  "finance.payment.record", "finance.payment.confirm", "finance.settings.manage", "enrollment.read", "enrollment.manage",
  "announcement.manage", "message.staff", "staff.read", "staff.manage", "listing.manage", "org.settings.manage",
  "org.branches.manage", "guardian.manage", "child.manage", "review.respond", "audit.read",
] as const;
export type OrgPerm = (typeof NAV_PERMS)[number];

/**
 * Which capabilities the caller holds anywhere in the organization (org-wide, in some branch, or
 * through a classroom assignment). Used only to decide which links to show — every write is
 * re-checked by the database at the row it touches.
 */
export async function orgCapabilities(tx: Tx, orgId: string): Promise<Set<OrgPerm>> {
  const rows = await tx<{ p: OrgPerm }[]>`
    select p from unnest(${NAV_PERMS as unknown as string[]}::text[]) p
    where private.has_perm(${orgId}, p)
       or exists (select 1 from public.branches b where b.organization_id = ${orgId} and private.has_perm(${orgId}, p, b.id))
       or exists (select 1 from public.classrooms c where c.organization_id = ${orgId} and c.deleted_at is null
                  and private.has_classroom_perm(c.id, p))`;
  return new Set(rows.map((r) => r.p));
}

export async function orgSummary(tx: Tx, orgId: string) {
  const [org] = await tx<{ id: string; slug: string; displayName: string; legalName: string | null; taxId: string | null;
    status: string; verificationStatus: string; isDemo: boolean; suspendedReason: string | null }[]>`
    select id, slug, display_name, legal_name, tax_id, status::text, verification_status::text, is_demo, suspended_reason
    from public.organizations where id = ${orgId}`;
  return org ?? null;
}

export async function branches(tx: Tx, orgId: string) {
  return tx<{ id: string; name: string; cityId: number | null; districtId: number | null; addressLine: string | null;
    phone: string | null; email: string | null; openingHours: { text?: string } | null; isActive: boolean }[]>`
    select id, name, city_id, district_id, address_line, phone, email::text, opening_hours, is_active
    from public.branches where organization_id = ${orgId} order by name`;
}

export async function classrooms(tx: Tx, orgId: string) {
  return tx<{ id: string; branchId: string; branchName: string; name: string; capacity: number; enrolled: number;
    staff: { memberId: string; name: string | null; isLead: boolean }[] }[]>`
    select c.id, c.branch_id, b.name as branch_name, c.name, c.capacity,
           (select count(*)::int from public.enrollments e where e.classroom_id = c.id and e.status in ('active','pending')) as enrolled,
           coalesce((select json_agg(json_build_object('memberId', cs.member_id, 'name', p.full_name, 'isLead', cs.is_lead) order by cs.is_lead desc, p.full_name)
                     from public.classroom_staff cs join public.organization_members m on m.id = cs.member_id
                     left join public.profiles p on p.id = m.user_id where cs.classroom_id = c.id), '[]'::json) as staff
    from public.classrooms c join public.branches b on b.id = c.branch_id
    where c.organization_id = ${orgId} and c.deleted_at is null and c.is_active
    order by b.name, c.name`;
}

/** Classrooms where the caller holds `perm` (teachers: only their assigned rooms). */
export async function classroomsWith(tx: Tx, orgId: string, perm: string) {
  return tx<{ id: string; name: string; branchName: string }[]>`
    select c.id, c.name, b.name as branch_name from public.classrooms c join public.branches b on b.id = c.branch_id
    where c.organization_id = ${orgId} and c.deleted_at is null and c.is_active and private.has_classroom_perm(c.id, ${perm})
    order by b.name, c.name`;
}

export async function feePlans(tx: Tx, orgId: string) {
  return tx<{ id: string; name: { az?: string }; amountMinor: number; frequency: string; branchId: string | null; dueDay: number | null }[]>`
    select id, name, amount_minor, frequency::text, branch_id, due_day from public.fee_plans
    where organization_id = ${orgId} and is_active and deleted_at is null order by amount_minor`;
}

export async function paymentMethods(tx: Tx, orgId: string) {
  return tx<{ id: string; kind: string; label: { az?: string } }[]>`
    select id, kind::text, label from public.payment_methods where organization_id = ${orgId} and is_active order by kind`;
}

export async function activeMembers(tx: Tx, orgId: string) {
  return tx<{ memberId: string; name: string | null; email: string | null; roles: string[] }[]>`
    select m.id as member_id, p.full_name as name, p.email::text,
           coalesce(array_agg(r.role::text order by r.role) filter (where r.id is not null), '{}') as roles
    from public.organization_members m left join public.profiles p on p.id = m.user_id
    left join public.member_roles r on r.member_id = m.id
    where m.organization_id = ${orgId} and m.status = 'active'
    group by m.id, p.id order by p.full_name nulls last`;
}

export async function childPicker(tx: Tx, orgId: string) {
  return tx<{ id: string; name: string; branchId: string }[]>`
    select id, first_name || ' ' || last_name as name, branch_id from public.children
    where organization_id = ${orgId} and deleted_at is null and status in ('applicant','active')
    order by first_name, last_name limit 1000`;
}
