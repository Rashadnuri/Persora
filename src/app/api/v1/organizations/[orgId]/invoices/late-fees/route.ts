import { readJson, route } from "@/server/http/handler";
import { pathId } from "@/server/http/params";
import { ok } from "@/server/http/response";
import * as finance from "@/server/repositories/finance";
import { lateFeesBody } from "@/server/validation/schemas";

/**
 * POST /api/v1/organizations/:orgId/invoices/late-fees — creates late-fee invoices for overdue
 * tuition per the fee plan's policy (after the grace period). Idempotent; never charges a fee on a fee.
 */
export const POST = route<{ orgId: string }>(async ({ req, params, db }) => {
  const orgId = pathId(params.orgId);
  const body = await readJson(req, lateFeesBody);
  return ok({ created: await db((tx) => finance.applyLateFees(tx, orgId, body.asOf)) });
});
