import { route } from "@/server/http/handler";
import { pathId } from "@/server/http/params";
import { noContent } from "@/server/http/response";
import * as orgs from "@/server/repositories/organizations";

/** DELETE /api/v1/member-roles/:id — revoke a role assignment (rank-checked in SQL). */
export const DELETE = route<{ id: string }>(async ({ params, db, requestId }) => {
  const id = pathId(params.id);
  await db((tx) => orgs.revokeRole(tx, id));
  return noContent(requestId);
});
