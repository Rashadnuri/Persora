import "server-only";
import type { NextRequest } from "next/server";
import type { z } from "zod";
import type { Actor } from "../auth/actor";
import { resolveActor, type CredentialSource } from "../auth/session";
import { createAuthClient, type AuthClient } from "../auth/supabase";
import type { Tx } from "../db/client";
import { withRls } from "../db/rls";
import { getEnv } from "../env";
import { AppError, toAppError } from "./errors";
import { clientIp, enforceRateLimit, RATE_LIMITS, type RateLimitRule } from "./rate-limit";
import { fail } from "./response";

const MAX_JSON_BYTES = 64 * 1024;
const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export interface Ctx<P> {
  req: NextRequest;
  params: P;
  requestId: string;
  ip: string;
  actor: Actor | null;
  /** Runs queries under RLS as the caller (or anon). The only way handlers reach data. */
  db: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>;
  /** Supabase Auth client bound to this request's cookies; cookies it sets are added to the response. */
  auth: () => AuthClient;
}

export interface AuthedCtx<P> extends Ctx<P> {
  actor: Actor;
}

interface Options {
  /** default "required" */
  auth?: "required" | "optional";
  /** extra rate limits (each keyed per user, or per IP when anonymous); writes always get RATE_LIMITS.write */
  rateLimit?: RateLimitRule | RateLimitRule[];
  /**
   * "cookie" (default): origin check only for cookie-authenticated writes.
   * "always": also for anonymous writes — auth endpoints that SET session cookies (login CSRF).
   */
  csrf?: "cookie" | "always";
}

type RouteArgs<P> = { params: Promise<P> };

/**
 * Wraps a route handler with: request id, authentication (verified JWT), CSRF origin check for
 * cookie-authenticated writes, rate limiting, and error mapping to the standard envelope.
 * Authorisation itself is enforced by Postgres (RLS + checks inside SQL functions).
 */
export function route<P = Record<string, never>>(
  handler: (ctx: AuthedCtx<P>) => Promise<Response>,
  options?: Options & { auth?: "required" },
): (req: NextRequest, args: RouteArgs<P>) => Promise<Response>;
export function route<P = Record<string, never>>(
  handler: (ctx: Ctx<P>) => Promise<Response>,
  options: Options & { auth: "optional" },
): (req: NextRequest, args: RouteArgs<P>) => Promise<Response>;
export function route<P>(handler: (ctx: never) => Promise<Response>, options: Options = {}) {
  return async (req: NextRequest, args: RouteArgs<P>) => {
    const requestId = crypto.randomUUID();
    let authClient: AuthClient | null = null;
    const auth = () => (authClient ??= createAuthClient(req));
    const withCookies = (res: Response) => (authClient ? authClient.commit(res) : res);
    try {
      const env = getEnv();
      const ip = clientIp(req.headers, env.TRUSTED_PROXY_HOPS);
      const { actor, source } = await resolveActor(req, auth);
      if ((options.auth ?? "required") === "required" && !actor) {
        throw new AppError("UNAUTHENTICATED", "Sign in to continue.");
      }
      if (MUTATING.has(req.method)) {
        assertSameOrigin(req, options.csrf === "always" ? "cookie" : source, env.APP_URL);
        await enforceRateLimit(RATE_LIMITS.write, actor ? `u:${actor.userId}` : `ip:${ip}`);
      }
      for (const rule of [options.rateLimit ?? []].flat()) {
        await enforceRateLimit(rule, actor ? `u:${actor.userId}` : `ip:${ip}`);
      }
      const params = (await args.params) as P;
      const ctx: Ctx<P> = {
        req, params, requestId, ip, actor, auth,
        db: (fn) => withRls(actor, requestId, fn),
      };
      const res = withCookies(await (handler as (c: Ctx<P>) => Promise<Response>)(ctx));
      res.headers.set("x-request-id", requestId);
      return res;
    } catch (e) {
      const err = toAppError(e);
      if (err.code === "INTERNAL") console.error(`[api] ${requestId}`, e);
      return withCookies(fail(err, requestId));
    }
  };
}

/**
 * Cookie-authenticated writes must come from our own origin (defence in depth on top of
 * SameSite=Lax). Bearer-token requests are not CSRF-able and are exempt.
 */
export function assertSameOrigin(req: Request, source: CredentialSource, appUrl: string) {
  if (source !== "cookie") return;
  const origin = req.headers.get("origin");
  const expected = new URL(appUrl).origin;
  const selfOrigin = new URL(req.url).origin;
  if (!origin || (origin !== expected && origin !== selfOrigin)) {
    throw new AppError("FORBIDDEN", "Cross-site request refused.");
  }
}

/** Parses and validates a JSON body (size-limited). */
export async function readJson<S extends z.ZodType>(req: Request, schema: S): Promise<z.infer<S>> {
  const type = req.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/json")) {
    throw new AppError("UNSUPPORTED_MEDIA_TYPE", "Send the request body as application/json.");
  }
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > MAX_JSON_BYTES) throw new AppError("PAYLOAD_TOO_LARGE", "The request body is too large.");
  const text = await req.text();
  if (new TextEncoder().encode(text).byteLength > MAX_JSON_BYTES) {
    throw new AppError("PAYLOAD_TOO_LARGE", "The request body is too large.");
  }
  let raw: unknown;
  try {
    raw = text ? JSON.parse(text) : {};
  } catch {
    throw new AppError("BAD_REQUEST", "The request body is not valid JSON.");
  }
  return validate(schema, raw);
}

/** Validates URL query parameters. */
export function readQuery<S extends z.ZodType>(req: NextRequest, schema: S): z.infer<S> {
  const raw: Record<string, string | string[]> = {};
  for (const [k, v] of req.nextUrl.searchParams) {
    const prev = raw[k];
    raw[k] = prev === undefined ? v : Array.isArray(prev) ? [...prev, v] : [prev, v];
  }
  return validate(schema, raw);
}

export function validate<S extends z.ZodType>(schema: S, raw: unknown): z.infer<S> {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError("VALIDATION_FAILED", "The request is invalid.",
      parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
  }
  return parsed.data;
}
