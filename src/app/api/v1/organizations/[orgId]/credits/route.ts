import { readQuery, route } from "@/server/http/handler";
import { pathId } from "@/server/http/params";
import { ok } from "@/server/http/response";
import * as finance from "@/server/repositories/finance";
import { id } from "@/server/validation/common";
import { z } from "zod";

/** GET /api/v1/organizations/:orgId/credits?childId — confirmed payments with an unallocated remainder (overpayments). */
export const GET = route<{ orgId: string }>(async ({ req, params, db }) => {
  const orgId = pathId(params.orgId);
  const q = readQuery(req, z.object({ childId: id.optional() }));
  return ok(await db((tx) => finance.listCredits(tx, orgId, q.childId)));
});
