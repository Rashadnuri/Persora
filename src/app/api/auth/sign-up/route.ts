import { safeNext } from "@/server/auth/redirect";
import { getEnv } from "@/server/env";
import { AppError } from "@/server/http/errors";
import { readJson, route } from "@/server/http/handler";
import { ok } from "@/server/http/response";
import { RATE_LIMITS } from "@/server/http/rate-limit";
import { signUpBody } from "@/server/validation/schemas";

/**
 * POST /api/auth/sign-up — creates the account and sends a verification e-mail (Supabase Auth).
 * The answer is identical whether or not the address is already registered (no account enumeration).
 * Roles are never accepted here: access comes only from invitations or registering an organization.
 */
export const POST = route(async ({ req, requestId, auth }) => {
  const body = await readJson(req, signUpBody);
  const env = getEnv();
  const supabase = auth().client;
  const confirm = new URL("/auth/confirm", env.APP_URL);
  confirm.searchParams.set("next", safeNext(body.next));
  const { error } = await supabase.auth.signUp({
    email: body.email,
    password: body.password,
    options: { emailRedirectTo: confirm.toString(), data: { full_name: body.fullName } },
  });
  if (error) {
    if (!error.status || error.status >= 500) {
      console.error(`[auth] ${requestId} sign-up upstream error`, error.status, error.code);
      throw new AppError("UPSTREAM_UNAVAILABLE", "Registration is temporarily unavailable.");
    }
    if (error.status === 422 || /password/i.test(error.message)) {
      throw new AppError("VALIDATION_FAILED", "The password does not meet the requirements.", { rule: error.code ?? "weak_password" });
    }
    if (error.status === 429) throw new AppError("RATE_LIMITED", "Too many requests. Try again later.");
    if (!/already|registered|exists/i.test(error.message)) {
      console.error(`[auth] ${requestId} sign-up failed`, error.status, error.code);
      throw new AppError("UPSTREAM_UNAVAILABLE", "Registration is temporarily unavailable.");
    }
  }
  return ok({ status: "verification_sent", message: "If the address can be registered, a verification e-mail is on its way." },
    { status: 202, requestId });
}, { auth: "optional", csrf: "always", rateLimit: RATE_LIMITS.signUp });
