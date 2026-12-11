import { route } from "@/server/http/handler";
import { AppError } from "@/server/http/errors";
import { pathId } from "@/server/http/params";
import { ok } from "@/server/http/response";
import * as finance from "@/server/repositories/finance";

/**
 * GET /api/v1/children/:id/balance — outstanding, overdue, credit and pending-confirmation amounts
 * in minor units. Guardians need the can_view_finance flag; staff need finance.read (RLS).
 */
export const GET = route<{ id: string }>(async ({ params, db }) => {
  const id = pathId(params.id);
  const b = await db((tx) => finance.childBalance(tx, id));
  if (!b) throw new AppError("NOT_FOUND", "No balance is visible for this child.");
  return ok(b);
});
