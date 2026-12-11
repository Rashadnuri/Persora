"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createServerClient } from "@supabase/ssr";
import { getEnv } from "../env";
import { AUTH_COOKIE_OPTIONS } from "../auth/supabase";

/**
 * Signs out: revokes the session at Supabase Auth when reachable, and ALWAYS removes the session
 * cookies locally (an unreachable Auth server must not leave the user signed in on this device).
 */
export async function signOutAction() {
  const store = await cookies();
  const env = getEnv();
  const client = createServerClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    cookieOptions: AUTH_COOKIE_OPTIONS,
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => { for (const c of list) store.set(c.name, c.value, { ...c.options, ...AUTH_COOKIE_OPTIONS }); },
    },
    auth: { flowType: "pkce", autoRefreshToken: false, detectSessionInUrl: false },
  });
  try {
    const { error } = await client.auth.signOut({ scope: "local" });
    if (error) console.warn("[auth] sign-out could not reach Supabase Auth; clearing the local session only", error.status);
  } catch (e) {
    console.warn("[auth] sign-out failed upstream; clearing the local session only", e instanceof Error ? e.message : e);
  }
  for (const c of store.getAll()) {
    if (/^sb-.+-auth-token/.test(c.name)) store.set(c.name, "", { ...AUTH_COOKIE_OPTIONS, maxAge: 0 });
  }
  redirect("/");
}
