import { readJson, route } from "@/server/http/handler";
import { ok } from "@/server/http/response";
import { RATE_LIMITS } from "@/server/http/rate-limit";
import * as orgs from "@/server/repositories/organizations";
import { acceptInvitationBody } from "@/server/validation/schemas";

/**
 * POST /api/v1/invitations/accept — the signed-in user accepts with the token from their message.
 * The database requires a verified e-mail/phone that matches the invitation's address.
 */
export const POST = route(async ({ req, db }) => {
  const { token } = await readJson(req, acceptInvitationBody);
  return ok(await db((tx) => orgs.acceptInvitation(tx, token)));
}, { rateLimit: RATE_LIMITS.invitationAccept });
