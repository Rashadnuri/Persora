import { getEnv } from "@/server/env";
import { AppError } from "@/server/http/errors";
import { readJson, route } from "@/server/http/handler";
import { ok } from "@/server/http/response";
import { RATE_LIMITS } from "@/server/http/rate-limit";
import { passwordResetBody } from "@/server/validation/schemas";

/**
 * POST /api/auth/password/reset — sends a recovery link. Always answers 202 with the same message
 * (no account enumeration). The link signs the user in via /auth/confirm (type=recovery); the new
 * password is then set with POST /api/auth/password/update.
 */
export const POST = route(async ({ req, requestId, auth }) => {
  const { email } = await readJson(req, passwordResetBody);
  const env = getEnv();
  const supabase = auth().client;
  const confirm = new URL("/auth/confirm", env.APP_URL);
  confirm.searchParams.set("next", "/sifre/yeni");
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: confirm.toString() });
  if (error && (!error.status || error.status >= 500)) {
    // the e-mail was NOT sent: say so instead of claiming success
    console.error(`[auth] ${requestId} reset upstream error`, error.status, error.code);
    throw new AppError("UPSTREAM_UNAVAILABLE", "Password recovery is temporarily unavailable.");
  }
  return ok({ status: "sent", message: "If an account exists for this address, a recovery e-mail is on its way." },
    { status: 202, requestId });
}, { auth: "optional", csrf: "always", rateLimit: RATE_LIMITS.passwordReset });
