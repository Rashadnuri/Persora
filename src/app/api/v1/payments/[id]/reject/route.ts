import { readJson, route } from "@/server/http/handler";
import { pathId } from "@/server/http/params";
import { ok } from "@/server/http/response";
import * as finance from "@/server/repositories/finance";
import { mustGetPayment } from "@/server/services/finance";
import { voidBody } from "@/server/validation/schemas";

/** POST /api/v1/payments/:id/reject — reject a pending payment with a reason; it never affects balances. */
export const POST = route<{ id: string }>(async ({ req, params, db }) => {
  const id = pathId(params.id);
  const { reason } = await readJson(req, voidBody);
  return ok(await db(async (tx) => {
    await finance.rejectPayment(tx, id, reason);
    return mustGetPayment(tx, id);
  }));
});
