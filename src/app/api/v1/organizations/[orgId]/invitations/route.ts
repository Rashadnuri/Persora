import { readJson, route } from "@/server/http/handler";
import { pathId } from "@/server/http/params";
import { created, ok } from "@/server/http/response";
import { RATE_LIMITS } from "@/server/http/rate-limit";
import * as orgs from "@/server/repositories/organizations";
import { createInvitationBody } from "@/server/validation/schemas";

/** GET /api/v1/organizations/:orgId/invitations — staff.manage / guardian.manage (RLS). Token hashes are never returned. */
export const GET = route<{ orgId: string }>(async ({ params, db }) => {
  const orgId = pathId(params.orgId);
  return ok(await db((tx) => orgs.listInvitations(tx, orgId)));
});

/**
 * POST /api/v1/organizations/:orgId/invitations — staff or guardian invitation. The one-time token
 * is returned once (for delivery by e-mail/SMS); only its SHA-256 hash is stored.
 */
export const POST = route<{ orgId: string }>(async ({ req, params, db, requestId }) => {
  const orgId = pathId(params.orgId);
  const body = await readJson(req, createInvitationBody);
  const inv = await db((tx) => orgs.createInvitation(tx, orgId, body.kind === "staff"
    ? { kind: "staff", email: body.email, phone: body.phone, role: body.role, branchId: body.branchId, teacherId: body.teacherId }
    : { kind: "guardian", email: body.email, phone: body.phone, guardianId: body.guardianId }));
  return created({ invitationId: inv.invitationId, token: inv.token, expiresAt: inv.expiresAt }, requestId);
}, { rateLimit: RATE_LIMITS.invitationCreate });
