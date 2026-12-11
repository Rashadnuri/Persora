import "server-only";
import type { Tx } from "../db/client";
import { offsetOf } from "../http/pagination";

/**
 * Organization, membership, role and invitation operations. Writes go exclusively through
 * SECURITY DEFINER functions that check permissions, rank and verification in the database
 * (migration 1400); direct table writes are revoked from clients.
 */
export async function createOrganization(tx: Tx, input: {
  slug: string; displayName: string; branchName: string; cityId?: number; districtId?: number;
}) {
  const [row] = await tx<{ id: string; slug: string; displayName: string; status: string }[]>`
    select id, slug, display_name, status::text
    from public.create_organization(${input.slug}, ${input.displayName}, ${input.branchName},
                                    ${input.cityId ?? null}, ${input.districtId ?? null})`;
  return row!;
}

export async function listMembers(tx: Tx, orgId: string, page: number, pageSize: number) {
  return tx<{ memberId: string; userId: string; fullName: string | null; email: string | null; status: string;
               roles: { id: string; role: string; branchId: string | null }[]; total: number }[]>`
    select m.id as member_id, m.user_id, p.full_name, p.email, m.status::text,
           coalesce(json_agg(json_build_object('id', r.id, 'role', r.role, 'branchId', r.branch_id))
                    filter (where r.id is not null), '[]'::json) as roles,
           count(*) over () as total
    from public.organization_members m
    left join public.profiles p on p.id = m.user_id
    left join public.member_roles r on r.member_id = m.id
    where m.organization_id = ${orgId} and m.status <> 'removed'
    group by m.id, p.id
    order by p.full_name nulls last, m.joined_at
    limit ${pageSize} offset ${offsetOf(page, pageSize)}`;
}

export async function assignRole(tx: Tx, memberId: string, role: string, branchId?: string) {
  const [row] = await tx<{ id: string; memberId: string; role: string; branchId: string | null }[]>`
    select id, member_id, role::text, branch_id
    from public.assign_role(${memberId}, ${role}::public.org_role, ${branchId ?? null})`;
  return row!;
}

export async function revokeRole(tx: Tx, memberRoleId: string) {
  await tx`select public.revoke_role(${memberRoleId})`;
}

export async function removeMember(tx: Tx, memberId: string) {
  await tx`select public.remove_member(${memberId})`;
}

export async function createInvitation(tx: Tx, orgId: string, input: {
  kind: "staff" | "guardian"; email?: string; phone?: string; role?: string; branchId?: string;
  guardianId?: string; teacherId?: string;
}) {
  const [row] = await tx<{ invitationId: string; token: string; expiresAt: Date }[]>`
    select invitation_id, token, expires_at
    from public.create_invitation(${orgId}, ${input.kind}::public.invitation_kind, ${input.email ?? null},
                                  ${input.phone ?? null}, ${input.role ?? null}::public.org_role,
                                  ${input.branchId ?? null}, ${input.guardianId ?? null}, ${input.teacherId ?? null})`;
  return row!;
}

export async function revokeInvitation(tx: Tx, invitationId: string) {
  await tx`select public.revoke_invitation(${invitationId})`;
}

export async function acceptInvitation(tx: Tx, token: string) {
  const [row] = await tx<{ organizationId: string; kind: string }[]>`
    select organization_id, kind::text from public.accept_invitation(${token})`;
  return row!;
}

export async function listInvitations(tx: Tx, orgId: string) {
  return tx<{ id: string; kind: string; email: string | null; phone: string | null; role: string | null;
               status: string; expiresAt: Date; createdAt: Date }[]>`
    select id, kind::text, email::text, phone, role::text, status::text, expires_at, created_at
    from public.invitations where organization_id = ${orgId}
    order by created_at desc limit 200`;
}
