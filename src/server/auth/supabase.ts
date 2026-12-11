import "server-only";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getEnv } from "../env";

type CookieToSet = { name: string; value: string; options?: Parameters<NextResponse["cookies"]["set"]>[2] };

export const AUTH_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
};

/**
 * Supabase client bound to ONE request's auth cookies. Used only for Supabase Auth operations
 * (sign-up, sign-in, sign-out, password recovery, e-mail confirmation, reading the session token);
 * data access never goes through it. Cookies it sets (session created/refreshed/cleared) are
 * collected and written to the response with `commit()`: httpOnly, Secure in production, SameSite=Lax.
 */
export function createAuthClient(req: NextRequest) {
  const env = getEnv();
  const pending: CookieToSet[] = [];
  const client = createServerClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    cookieOptions: AUTH_COOKIE_OPTIONS,
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        for (const c of list) {
          req.cookies.set(c.name, c.value);
          pending.push({ name: c.name, value: c.value, options: { ...c.options, ...AUTH_COOKIE_OPTIONS } });
        }
      },
    },
    auth: { flowType: "pkce", autoRefreshToken: false, detectSessionInUrl: false, persistSession: true },
  });
  return {
    client,
    hasPendingCookies: () => pending.length > 0,
    /** Copies collected Set-Cookie operations onto the response (returns a NextResponse). */
    commit(res: Response): Response {
      if (pending.length === 0) return res;
      const out = res instanceof NextResponse ? res : new NextResponse(res.body, res);
      for (const c of pending) out.cookies.set(c.name, c.value, c.options);
      return out;
    },
  };
}

export type AuthClient = ReturnType<typeof createAuthClient>;
