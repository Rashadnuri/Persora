import { route } from "@/server/http/handler";
import { pathId } from "@/server/http/params";
import { ok } from "@/server/http/response";
import * as finance from "@/server/repositories/finance";
import { mustGetInvoice } from "@/server/services/finance";

/** POST /api/v1/invoices/:id/issue — freezes lines, assigns the gapless number, audit-logged. */
export const POST = route<{ id: string }>(async ({ params, db }) => {
  const id = pathId(params.id);
  return ok(await db(async (tx) => {
    await finance.issueInvoice(tx, id);
    return mustGetInvoice(tx, id);
  }));
});
