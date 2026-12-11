import { readJson, route } from "@/server/http/handler";
import { pathId } from "@/server/http/params";
import { created } from "@/server/http/response";
import * as finance from "@/server/repositories/finance";
import { mustGetInvoice } from "@/server/services/finance";
import { invoiceLineBody } from "@/server/validation/schemas";

/** POST /api/v1/invoices/:id/lines — draft invoices only; discounts must be negative (SQL). */
export const POST = route<{ id: string }>(async ({ req, params, db, requestId }) => {
  const id = pathId(params.id);
  const line = await readJson(req, invoiceLineBody);
  return created(await db(async (tx) => {
    await finance.addInvoiceLine(tx, id, line);
    return mustGetInvoice(tx, id);
  }), requestId);
});
