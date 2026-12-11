import { route } from "@/server/http/handler";
import { pathId } from "@/server/http/params";
import { ok } from "@/server/http/response";
import { getReceipt } from "@/server/services/finance";

/** GET /api/v1/payments/:id/receipt — receipt data for a confirmed (or later voided) payment. */
export const GET = route<{ id: string }>(async ({ params, db }) => {
  const id = pathId(params.id);
  return ok(await db((tx) => getReceipt(tx, id)));
});
