import { readJson, route } from "@/server/http/handler";
import { created } from "@/server/http/response";
import * as orgs from "@/server/repositories/organizations";
import { createOrganizationBody } from "@/server/validation/schemas";

/**
 * POST /api/v1/organizations — register a kindergarten. Requires a verified e-mail/phone; the
 * creator becomes owner; the organization starts as pending_verification (checked in SQL).
 */
export const POST = route(async ({ req, db, requestId }) => {
  const body = await readJson(req, createOrganizationBody);
  return created(await db((tx) => orgs.createOrganization(tx, body)), requestId);
}, { rateLimit: { name: "org.create", limit: 5, windowSeconds: 86400 } });
