import { createHash } from "node:crypto";
import { AppError } from "@/server/http/errors";
import { readJson, route } from "@/server/http/handler";
import { ok } from "@/server/http/response";
import { enforceRateLimit, RATE_LIMITS } from "@/server/http/rate-limit";
import { signInBody } from "@/server/validation/schemas";

/**
 * POST /api/auth/sign-in — e-mail + password. Limited per IP and per account (hashed key), with a
 * single generic error for unknown e-mail and wrong password. The session is written to httpOnly
 * cookies; the response contains no tokens.
 */
export const POST = route(async ({ req, requestId, auth }) => {
  const body = await readJson(req, signInBody);
  const account = createHash("sha256").update(body.email).digest("hex").slice(0, 32);
  await enforceRateLimit(RATE_LIMITS.signInAccount, `acct:${account}`);
  const supabase = auth().client;
  const { data, error } = await supabase.auth.signInWithPassword({ email: body.email, password: body.password });
  if (error || !data.user) {
    if (error?.code === "email_not_confirmed") {
      throw new AppError("EMAIL_NOT_VERIFIED", "Verify your e-mail address first.");
    }
    // status 0/undefined = network failure reaching Supabase Auth: report it, never disguise it as bad credentials
    if (error && (!error.status || error.status >= 500)) {
      console.error(`[auth] ${requestId} sign-in upstream error`, error.status, error.code);
      throw new AppError("UPSTREAM_UNAVAILABLE", "Sign-in is temporarily unavailable.");
    }
    throw new AppError("UNAUTHENTICATED", "The e-mail or password is incorrect.");
  }
  return ok({ user: { id: data.user.id, email: data.user.email ?? null }, mfaRequired: false });
}, { auth: "optional", csrf: "always", rateLimit: RATE_LIMITS.signIn });
