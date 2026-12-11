import { readQuery, route } from "@/server/http/handler";
import { paginate } from "@/server/http/pagination";
import { pathId } from "@/server/http/params";
import { ok } from "@/server/http/response";
import * as finance from "@/server/repositories/finance";
import { listBalancesQuery } from "@/server/validation/schemas";

/** GET /api/v1/organizations/:orgId/balances?onlyOverdue=true&branchId&q&sort=-overdue_minor&page&pageSize */
export const GET = route<{ orgId: string }>(async ({ req, params, db }) => {
  const orgId = pathId(params.orgId);
  const q = readQuery(req, listBalancesQuery);
  const rows = await db((tx) => finance.listBalances(tx, orgId, q));
  const { items, meta } = paginate(rows, q.page, q.pageSize);
  return ok(items, { meta });
});
