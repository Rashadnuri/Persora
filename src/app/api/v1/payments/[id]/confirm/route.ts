import { route } from "@/server/http/handler";
import { pathId } from "@/server/http/params";
import { ok } from "@/server/http/response";
import * as finance from "@/server/repositories/finance";
import { mustGetPayment } from "@/server/services/finance";

/** POST /api/v1/payments/:id/confirm — staff confirm a pending payment (finance.payment.confirm); assigns the receipt number. */
export const POST = route<{ id: string }>(async ({ params, db }) => {
  const id = pathId(params.id);
  return ok(await db(async (tx) => {
    await finance.confirmPayment(tx, id);
    return mustGetPayment(tx, id);
  }));
});
