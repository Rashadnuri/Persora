import "server-only";
import type { NextRequest } from "next/server";
import { AppError } from "../http/errors";
import type { Actor } from "./actor";
import { verifyAccessToken } from "./jwt";
import type { AuthClient } from "./supabase";

export type CredentialSource = "bearer" | "cookie" | "none";

/**
 * Resolves the caller from `Authorization: Bearer <access token>` (mobile / server clients) or the
 * Supabase session cookie (web). In both cases the token signature is verified locally; the cookie
 * is only a transport. Session refresh happens in src/proxy.ts.
 */
export async function resolveActor(req: NextRequest, auth: () => AuthClient): Promise<{ actor: Actor | null; source: CredentialSource }> {
  const header = req.headers.get("authorization");
  if (header) {
    const m = /^Bearer\s+([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+)$/.exec(header.trim());
    if (!m) throw new AppError("UNAUTHENTICATED", "Malformed Authorization header.");
    return { actor: await verifyAccessToken(m[1]!), source: "bearer" };
  }
  if (!req.cookies.getAll().some((c) => /^sb-.+-auth-token/.test(c.name))) return { actor: null, source: "none" };
  const { data } = await auth().client.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { actor: null, source: "none" };
  return { actor: await verifyAccessToken(token), source: "cookie" };
}
