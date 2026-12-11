import { route } from "@/server/http/handler";
import { pathId } from "@/server/http/params";
import { ok } from "@/server/http/response";
import { mustGetPayment } from "@/server/services/finance";

/** GET /api/v1/payments/:id */
export const GET = route<{ id: string }>(async ({ params, db }) => {
  const id = pathId(params.id);
  return ok(await db((tx) => mustGetPayment(tx, id)));
});
