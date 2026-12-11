import "server-only";
import { cache } from "react";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { createServerClient } from "@supabase/ssr";
import { getEnv } from "../env";
import { withRls } from "../db/rls";
import type { Tx } from "../db/client";
import type { Actor } from "./actor";
import { verifyAccessToken } from "./jwt";
import { AUTH_COOKIE_OPTIONS } from "./supabase";
import { getMe } from "../services/me";

/**
 * The signed-in user for Server Components and Server Actions.
 * The session cookie is only a transport: the access token inside it is verified locally
 * (signature, issuer, audience, expiry) exactly as the API does. Roles are never read from the
 * token or the client; they are resolved in the database (see getViewerContext).
 */
export const getViewer = cache(async (): Promise<Actor | null> => {
  const store = await cookies();
  if (!store.getAll().some((c) => /^sb-.+-auth-token/.test(c.name))) return null;
  const env = getEnv();
  const client = createServerClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    cookieOptions: AUTH_COOKIE_OPTIONS,
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        // Writable only inside Server Actions; refresh in render is done by src/proxy.ts.
        try {
          for (const c of list) store.set(c.name, c.value, { ...c.options, ...AUTH_COOKIE_OPTIONS });
        } catch {
          /* read-only during render */
        }
      },
    },
    auth: { flowType: "pkce", autoRefreshToken: false, detectSessionInUrl: false, persistSession: true },
  });
  const { data } = await client.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return null;
  try {
    return await verifyAccessToken(token);
  } catch {
    return null;
  }
});

/**
 * Database access under RLS as the signed-in viewer. Signed-out callers are sent to sign-in before
 * any query runs (pages render in parallel with their layouts, so a layout check alone is not a
 * guard). Public pages use publicDb.
 */
export async function db<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  const actor = await getViewer();
  if (!actor) redirect("/giris");
  return withRls(actor, randomUUID(), fn);
}

/** Database access as the anonymous public (marketplace pages). */
export async function publicDb<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return withRls(null, randomUUID(), fn);
}

export async function requireViewer(nextPath: string): Promise<Actor> {
  const actor = await getViewer();
  if (!actor) redirect(`/giris?next=${encodeURIComponent(nextPath)}`);
  return actor;
}

/** Profile, memberships, guardianships and platform roles — all as resolved under RLS. */
export const getViewerContext = cache(async () => {
  const actor = await getViewer();
  if (!actor) return null;
  const me = await withRls(actor, randomUUID(), (tx) => getMe(tx, actor));
  return { actor, ...me };
});

export type ViewerContext = NonNullable<Awaited<ReturnType<typeof getViewerContext>>>;

/** Where a signed-in user lands: their organization, their family portal, or the admin console. */
export function homeFor(ctx: ViewerContext): string {
  if (ctx.platformRoles.length > 0) return "/admin";
  const m = ctx.memberships[0];
  if (m) return `/app/${m.organizationId}`;
  return "/valideyn";
}

/** Platform console gate for each admin page (UI only; every admin RPC re-checks the role in SQL). */
export const requirePlatformAdmin = cache(async () => {
  await requireViewer("/admin");
  const ctx = (await getViewerContext())!;
  if (ctx.platformRoles.length === 0) notFound();
  return ctx;
});
