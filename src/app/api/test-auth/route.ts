import { randomUUID, timingSafeEqual } from "node:crypto";
import { SignJWT } from "jose";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { AUTH_COOKIE_OPTIONS } from "@/server/auth/supabase";

/**
 * TEST DOUBLE — LOCAL END-TO-END TESTS ONLY. Not a sign-in method.
 *
 * Creates a Supabase-format session cookie for a fixture user so browser tests can run without a
 * Supabase Auth server. It is inert (404) unless ALL of these hold:
 *   - E2E_AUTH_SECRET is set (>= 32 chars) and the request carries it in `x-e2e-secret`;
 *   - SUPABASE_URL points at localhost / 127.0.0.1 (never a real project);
 *   - SUPABASE_JWT_SECRET is set (tokens are signed exactly like Supabase's, and verified by the
 *     same code path as real tokens; the database still enforces every permission).
 */
function enabled(req: NextRequest): { url: URL; secret: string } | null {
  const e2e = process.env.E2E_AUTH_SECRET;
  const jwtSecret = process.env.SUPABASE_JWT_SECRET;
  const raw = process.env.SUPABASE_URL;
  if (!e2e || e2e.length < 32 || !jwtSecret || !raw) return null;
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) return null;
  const given = Buffer.from(req.headers.get("x-e2e-secret") ?? "");
  const want = Buffer.from(e2e);
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null;
  return { url, secret: jwtSecret };
}

const body = z.object({ userId: z.guid(), email: z.email().optional() });

export async function POST(req: NextRequest) {
  const cfg = enabled(req);
  if (!cfg) return new NextResponse(null, { status: 404 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "userId required" }, { status: 422 });
  const { userId, email } = parsed.data;
  const now = Math.floor(Date.now() / 1000);
  const access = await new SignJWT({ role: "authenticated", aal: "aal1", session_id: randomUUID(), ...(email ? { email } : {}) })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(userId).setIssuer(`${cfg.url.origin}/auth/v1`).setAudience("authenticated")
    .setIssuedAt(now).setExpirationTime(now + 3600).sign(new TextEncoder().encode(cfg.secret));
  const session = {
    access_token: access, refresh_token: `e2e-${randomUUID()}`, token_type: "bearer", expires_in: 3600, expires_at: now + 3600,
    user: { id: userId, aud: "authenticated", role: "authenticated", email, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
  };
  const name = `sb-${cfg.url.hostname.split(".")[0]}-auth-token`;
  const res = NextResponse.json({ ok: true, testDouble: true });
  res.cookies.set(name, `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`, { ...AUTH_COOKIE_OPTIONS, maxAge: 3600 });
  return res;
}

export function GET() {
  return new NextResponse(null, { status: 404 });
}
