import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Session refresh. When the Supabase access token in the auth cookies is near expiry,
 * getClaims() refreshes it and the new cookies are written to both the forwarded request (so the
 * route handler sees the fresh token) and the response. It makes NO authorisation decisions:
 * every API route verifies the token itself and the database enforces access.
 */
export async function proxy(request: NextRequest) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  // Without a session cookie or configuration there is nothing to refresh.
  if (!url || !key || !request.cookies.getAll().some((c) => /^sb-.+-auth-token/.test(c.name))) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookieOptions: { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/" },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
      },
    },
    auth: { flowType: "pkce", detectSessionInUrl: false },
  });
  try {
    await supabase.auth.getClaims();
  } catch {
    // An unreachable Auth server must not take the site down; the route will answer 401.
  }
  return response;
}

export const config = {
  matcher: ["/api/:path*", "/app/:path*", "/valideyn/:path*", "/admin/:path*", "/admin", "/kabinet", "/qosul", "/devet", "/sifre/:path*", "/auth/:path*"],
};
