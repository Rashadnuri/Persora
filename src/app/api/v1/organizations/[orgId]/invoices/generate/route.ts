import { readJson, route } from "@/server/http/handler";
import { pathId } from "@/server/http/params";
import { ok } from "@/server/http/response";
import * as finance from "@/server/repositories/finance";
import { generateInvoicesBody } from "@/server/validation/schemas";

/**
 * POST /api/v1/organizations/:orgId/invoices/generate — recurring tuition for a month from active
 * enrollments and fee plans, applying enrollment and sibling discounts. Idempotent per
 * enrollment and month (re-running creates nothing new).
 */
export const POST = route<{ orgId: string }>(async ({ req, params, db }) => {
  const orgId = pathId(params.orgId);
  const body = await readJson(req, generateInvoicesBody);
  return ok(await db((tx) => finance.generateMonthly(tx, orgId, body.period, body.branchId, body.issue)));
});
