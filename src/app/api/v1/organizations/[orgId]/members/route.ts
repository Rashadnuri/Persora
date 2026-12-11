import { readQuery, route } from "@/server/http/handler";
import { paginate, pageQuery } from "@/server/http/pagination";
import { pathId } from "@/server/http/params";
import { ok } from "@/server/http/response";
import * as orgs from "@/server/repositories/organizations";
import { z } from "zod";

const query = z.object({ page: pageQuery.page, pageSize: pageQuery.pageSize });

/** GET /api/v1/organizations/:orgId/members — requires staff.read (RLS). */
export const GET = route<{ orgId: string }>(async ({ req, params, db }) => {
  const orgId = pathId(params.orgId);
  const q = readQuery(req, query);
  const rows = await db((tx) => orgs.listMembers(tx, orgId, q.page, q.pageSize));
  const { items, meta } = paginate(rows, q.page, q.pageSize);
  return ok(items, { meta });
});
