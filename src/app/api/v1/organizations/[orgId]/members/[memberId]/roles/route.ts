import { readJson, route } from "@/server/http/handler";
import { pathId } from "@/server/http/params";
import { created } from "@/server/http/response";
import * as orgs from "@/server/repositories/organizations";
import { assignRoleBody } from "@/server/validation/schemas";

/**
 * POST /api/v1/organizations/:orgId/members/:memberId/roles — grant a role. The database refuses
 * self-grants, grants at or above the caller's own rank, and owner grants by non-owners.
 */
export const POST = route<{ orgId: string; memberId: string }>(async ({ req, params, db, requestId }) => {
  pathId(params.orgId);
  const memberId = pathId(params.memberId);
  const body = await readJson(req, assignRoleBody);
  return created(await db((tx) => orgs.assignRole(tx, memberId, body.role, body.branchId)), requestId);
});
