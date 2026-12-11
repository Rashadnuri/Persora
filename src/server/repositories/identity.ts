import "server-only";
import type { Tx } from "../db/client";

export interface MembershipRow {
  memberId: string;
  organizationId: string;
  organizationName: string | null;
  organizationSlug: string | null;
  organizationStatus: string | null;
  roles: { id: string; role: string; branchId: string | null }[];
}

export interface GuardianshipRow {
  guardianId: string;
  organizationId: string;
  childId: string;
  childFirstName: string;
  childLastName: string;
  relationship: string | null;
  canViewReports: boolean;
  canViewFinance: boolean;
}

/** Everything here is read under RLS as the caller: the database decides what they may see. */
export async function getProfile(tx: Tx, userId: string) {
  const [row] = await tx<{ id: string; fullName: string | null; email: string | null; phone: string | null; locale: string | null }[]>`
    select id, full_name, email, phone, locale from public.profiles where id = ${userId}`;
  return row ?? null;
}

export async function listMemberships(tx: Tx, userId: string) {
  return tx<MembershipRow[]>`
    select m.id as member_id, m.organization_id,
           o.display_name as organization_name, o.slug as organization_slug, o.status::text as organization_status,
           coalesce(json_agg(json_build_object('id', r.id, 'role', r.role, 'branchId', r.branch_id) order by r.role)
                    filter (where r.id is not null), '[]'::json) as roles
    from public.organization_members m
    left join public.organizations o on o.id = m.organization_id
    left join public.member_roles r on r.member_id = m.id
    where m.user_id = ${userId} and m.status = 'active'
    group by m.id, o.id
    order by o.display_name`;
}

export async function listGuardianships(tx: Tx, userId: string) {
  return tx<GuardianshipRow[]>`
    select g.id as guardian_id, g.organization_id, c.id as child_id,
           c.first_name as child_first_name, c.last_name as child_last_name,
           cg.relationship, cg.can_view_reports, cg.can_view_finance
    from public.guardians g
    join public.child_guardians cg on cg.guardian_id = g.id and cg.is_active
    join public.children c on c.id = cg.child_id
    where g.user_id = ${userId}
    order by c.first_name`;
}

export async function listPlatformRoles(tx: Tx, userId: string) {
  const rows = await tx<{ role: string }[]>`select role::text from public.platform_admins where user_id = ${userId}`;
  return rows.map((r) => r.role);
}
