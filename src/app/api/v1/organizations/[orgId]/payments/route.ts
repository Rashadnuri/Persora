import { readJson, readQuery, route } from "@/server/http/handler";
import { paginate } from "@/server/http/pagination";
import { pathId } from "@/server/http/params";
import { created, ok } from "@/server/http/response";
import * as finance from "@/server/repositories/finance";
import { mustGetPayment } from "@/server/services/finance";
import { listPaymentsQuery, recordPaymentBody } from "@/server/validation/schemas";

/** GET /api/v1/organizations/:orgId/payments?status&childId&branchId&q&sort&page&pageSize */
export const GET = route<{ orgId: string }>(async ({ req, params, db }) => {
  const orgId = pathId(params.orgId);
  const q = readQuery(req, listPaymentsQuery);
  const rows = await db((tx) => finance.listPayments(tx, orgId, q));
  const { items, meta } = paginate(rows, q.page, q.pageSize);
  return ok(items, { meta });
});

/**
 * POST /api/v1/organizations/:orgId/payments — staff record a payment received outside the
 * platform (cash, bank transfer…). Confirmed immediately only if the recorder holds
 * finance.payment.confirm; otherwise pending. Partial payments and overpayments (credit) allowed.
 */
export const POST = route<{ orgId: string }>(async ({ req, params, db, requestId }) => {
  const orgId = pathId(params.orgId);
  const body = await readJson(req, recordPaymentBody);
  return created(await db(async (tx) => mustGetPayment(tx, await finance.recordPayment(tx, orgId, body))), requestId);
});
