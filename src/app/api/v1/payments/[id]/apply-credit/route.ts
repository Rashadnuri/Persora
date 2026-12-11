import { readJson, route } from "@/server/http/handler";
import { pathId } from "@/server/http/params";
import { created } from "@/server/http/response";
import * as finance from "@/server/repositories/finance";
import { mustGetInvoice } from "@/server/services/finance";
import { applyCreditBody } from "@/server/validation/schemas";

/** POST /api/v1/payments/:id/apply-credit — allocate a confirmed payment's unallocated remainder to an invoice. */
export const POST = route<{ id: string }>(async ({ req, params, db, requestId }) => {
  const id = pathId(params.id);
  const body = await readJson(req, applyCreditBody);
  return created(await db(async (tx) => {
    await finance.applyCredit(tx, id, body.invoiceId, body.amountMinor);
    return mustGetInvoice(tx, body.invoiceId);
  }), requestId);
});
