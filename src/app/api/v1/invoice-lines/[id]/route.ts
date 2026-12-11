import { route } from "@/server/http/handler";
import { pathId } from "@/server/http/params";
import { noContent } from "@/server/http/response";
import * as finance from "@/server/repositories/finance";

/** DELETE /api/v1/invoice-lines/:id — draft invoices only. */
export const DELETE = route<{ id: string }>(async ({ params, db, requestId }) => {
  const id = pathId(params.id);
  await db((tx) => finance.removeInvoiceLine(tx, id));
  return noContent(requestId);
});
