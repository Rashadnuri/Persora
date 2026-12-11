import { AppError } from "@/server/http/errors";
import { readJson, route } from "@/server/http/handler";
import { ok } from "@/server/http/response";
import { RATE_LIMITS } from "@/server/http/rate-limit";
import { passwordUpdateBody } from "@/server/validation/schemas";

/** POST /api/auth/password/update — signed-in user (incl. a recovery session) sets a new password. */
export const POST = route(async ({ req, requestId, auth }) => {
  const { password } = await readJson(req, passwordUpdateBody);
  const supabase = auth().client;
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.status === 422) throw new AppError("VALIDATION_FAILED", "The password does not meet the requirements.");
    if (error.status === 401 || error.status === 403) throw new AppError("UNAUTHENTICATED", "Sign in again to change your password.");
    console.error(`[auth] ${requestId} password update failed`, error.status, error.code);
    throw new AppError("UPSTREAM_UNAVAILABLE", "Password change is temporarily unavailable.");
  }
  return ok({ status: "updated" });
}, { rateLimit: RATE_LIMITS.passwordReset });
