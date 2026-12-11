import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/server/auth/redirect";
import { createAuthClient } from "@/server/auth/supabase";

const TYPES: ReadonlySet<string> = new Set(["signup", "invite", "magiclink", "recovery", "email_change", "email"]);

/**
 * GET /auth/confirm?token_hash=…&type=signup|recovery|…&next=/path
 * Target of Supabase Auth e-mail links (configure the e-mail templates to link here). Verifies the
 * one-time token server-side, establishes the session cookie and redirects to a same-site path.
 */
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type");
  const next = safeNext(url.searchParams.get("next"));
  const fail = new URL("/giris", url.origin);
  fail.searchParams.set("xeta", "link");
  if (!tokenHash || !type || !TYPES.has(type) || !/^[A-Za-z0-9_-]{10,200}$/.test(tokenHash)) {
    return NextResponse.redirect(fail);
  }
  try {
    const auth = createAuthClient(req);
    const { error } = await auth.client.auth.verifyOtp({ type: type as EmailOtpType, token_hash: tokenHash });
    if (error) return NextResponse.redirect(fail);
    // the verified session cookies go on the redirect response
    return auth.commit(NextResponse.redirect(new URL(next, url.origin)));
  } catch {
    return NextResponse.redirect(fail);
  }
}
