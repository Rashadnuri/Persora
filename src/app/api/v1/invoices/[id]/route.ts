import { route } from "@/server/http/handler";
import { pathId } from "@/server/http/params";
import { noContent, ok } from "@/server/http/response";
import * as finance from "@/server/repositories/finance";
import { mustGetInvoice } from "@/server/services/finance";

/** GET /api/v1/invoices/:id — invoice with lines, allocations and derived status. */
export const GET = route<{ id: string }>(async ({ params, db }) => {
  const id = pathId(params.id);
  return ok(await db((tx) => mustGetInvoice(tx, id)));
});

/** DELETE /api/v1/invoices/:id — discards a DRAFT only. Issued invoices are voided, never deleted. */
export const DELETE = route<{ id: string }>(async ({ params, db, requestId }) => {
  const id = pathId(params.id);
  await db((tx) => finance.discardDraft(tx, id));
  return noContent(requestId);
});
