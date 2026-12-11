import { route } from "@/server/http/handler";
import { pathId } from "@/server/http/params";
import { ok } from "@/server/http/response";
import * as finance from "@/server/repositories/finance";

/**
 * GET /api/v1/organizations/:orgId/finance/reconciliation — consistency checks (invoice totals vs
 * lines, paid amounts vs confirmed allocations, over-allocation…). An empty list means consistent.
 */
export const GET = route<{ orgId: string }>(async ({ params, db }) => {
  const orgId = pathId(params.orgId);
  const issues = await db((tx) => finance.reconciliation(tx, orgId));
  return ok({ consistent: issues.length === 0, issues });
});
