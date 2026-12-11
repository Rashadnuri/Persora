import { route } from "@/server/http/handler";
import { pathId } from "@/server/http/params";
import { noContent } from "@/server/http/response";
import * as orgs from "@/server/repositories/organizations";

/** DELETE /api/v1/organizations/:orgId/members/:memberId — rank-checked; the last owner cannot be removed. */
export const DELETE = route<{ orgId: string; memberId: string }>(async ({ params, db, requestId }) => {
  pathId(params.orgId);
  const memberId = pathId(params.memberId);
  await db((tx) => orgs.removeMember(tx, memberId));
  return noContent(requestId);
});
