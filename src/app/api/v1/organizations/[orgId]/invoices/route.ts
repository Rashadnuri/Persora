import { readJson, readQuery, route } from "@/server/http/handler";
import { paginate } from "@/server/http/pagination";
import { pathId } from "@/server/http/params";
import { created, ok } from "@/server/http/response";
import * as finance from "@/server/repositories/finance";
import * as financeService from "@/server/services/finance";
import { AppError } from "@/server/http/errors";
import { createInvoiceBody, listInvoicesQuery } from "@/server/validation/schemas";

/**
 * GET /api/v1/organizations/:orgId/invoices?status=open|partially_paid|overdue|paid|draft|void
 *   &childId&branchId&dueFrom&dueTo&q&sort=-due_date&page&pageSize
 * Staff need finance.read; guardians see issued invoices of their children (can_view_finance).
 */
export const GET = route<{ orgId: string }>(async ({ req, params, db }) => {
  const orgId = pathId(params.orgId);
  const q = readQuery(req, listInvoicesQuery);
  const rows = await db((tx) => finance.listInvoices(tx, orgId, q));
  const { items, meta } = paginate(rows, q.page, q.pageSize);
  return ok(items, { meta });
});

/** POST /api/v1/organizations/:orgId/invoices — one-time invoice (draft + lines [+ issue]) in one transaction. */
export const POST = route<{ orgId: string }>(async ({ req, params, db, requestId }) => {
  const orgId = pathId(params.orgId);
  const body = await readJson(req, createInvoiceBody);
  const invoice = await db((tx) => financeService.createInvoice(tx, body));
  if (invoice.organizationId !== orgId) {
    throw new AppError("VALIDATION_FAILED", "The child does not belong to this organization.");
  }
  return created(invoice, requestId);
});
