import { readJson, route } from "@/server/http/handler";
import { created } from "@/server/http/response";
import { RATE_LIMITS } from "@/server/http/rate-limit";
import * as finance from "@/server/repositories/finance";
import { mustGetPayment } from "@/server/services/finance";
import { reportPaymentBody } from "@/server/validation/schemas";

/**
 * POST /api/v1/payments/report — a guardian reports a payment they made. It stays
 * pending_confirmation and counts toward no balance until staff confirm it.
 */
export const POST = route(async ({ req, db, requestId }) => {
  const body = await readJson(req, reportPaymentBody);
  return created(await db(async (tx) => mustGetPayment(tx, await finance.reportPayment(tx, body))), requestId);
}, { rateLimit: RATE_LIMITS.paymentReport });
