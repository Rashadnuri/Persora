import { readJson, route } from "@/server/http/handler";
import { pathId } from "@/server/http/params";
import { ok } from "@/server/http/response";
import * as finance from "@/server/repositories/finance";
import { mustGetInvoice } from "@/server/services/finance";
import { voidBody } from "@/server/validation/schemas";

/** POST /api/v1/invoices/:id/void — requires a reason; refused while confirmed/pending payments are allocated. */
export const POST = route<{ id: string }>(async ({ req, params, db }) => {
  const id = pathId(params.id);
  const { reason } = await readJson(req, voidBody);
  return ok(await db(async (tx) => {
    await finance.voidInvoice(tx, id, reason);
    return mustGetInvoice(tx, id);
  }));
});
