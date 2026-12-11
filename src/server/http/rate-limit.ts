import "server-only";
import { getSql } from "../db/client";
import { AppError } from "./errors";

export interface RateLimitRule {
  /** Stable bucket name, e.g. "auth.sign_in" */
  name: string;
  limit: number;
  windowSeconds: number;
}

/** Pre-set rules. Auth endpoints are limited per IP AND per target account. */
export const RATE_LIMITS = {
  signIn: { name: "auth.sign_in", limit: 10, windowSeconds: 300 },
  signInAccount: { name: "auth.sign_in.account", limit: 5, windowSeconds: 300 },
  signUp: { name: "auth.sign_up", limit: 5, windowSeconds: 3600 },
  passwordReset: { name: "auth.password_reset", limit: 5, windowSeconds: 3600 },
  invitationAccept: { name: "invitation.accept", limit: 10, windowSeconds: 600 },
  invitationCreate: { name: "invitation.create", limit: 50, windowSeconds: 3600 },
  paymentReport: { name: "payment.report", limit: 20, windowSeconds: 3600 },
  fileUrl: { name: "file.signed_url", limit: 300, windowSeconds: 300 },
  write: { name: "api.write", limit: 300, windowSeconds: 60 },
  inquiry: { name: "marketplace.inquiry", limit: 10, windowSeconds: 3600 },
  review: { name: "marketplace.review", limit: 5, windowSeconds: 86400 },
  message: { name: "message.send", limit: 60, windowSeconds: 300 },
} satisfies Record<string, RateLimitRule>;

/**
 * Fixed-window limiter backed by Postgres (private.rate_limit_hit), so limits hold across every
 * server instance. Throws 429 with Retry-After when exceeded.
 */
export async function enforceRateLimit(rule: RateLimitRule, subject: string) {
  const key = `${rule.name}:${subject}`.slice(0, 200);
  const sql = getSql();
  const [row] = await sql<{ allowed: boolean; remaining: number; retryAfterSeconds: number }[]>`
    select * from private.rate_limit_hit(${key}, ${rule.limit}, ${rule.windowSeconds})`;
  if (!row?.allowed) {
    const retry = String(row?.retryAfterSeconds ?? rule.windowSeconds);
    throw new AppError("RATE_LIMITED", "Too many requests. Try again later.", { retryAfterSeconds: Number(retry) },
      { "retry-after": retry });
  }
}

/**
 * Client IP from X-Forwarded-For, trusting exactly `hops` proxies (entries appended by our own
 * infrastructure); anything further left is client-controlled and ignored.
 */
export function clientIp(headers: Headers, hops: number): string {
  const xff = headers.get("x-forwarded-for");
  if (xff && hops > 0) {
    const parts = xff.split(",").map((s) => s.trim()).filter(Boolean);
    const candidate = parts[parts.length - hops];
    if (candidate) return candidate;
  }
  return headers.get("x-real-ip") ?? "unknown";
}
