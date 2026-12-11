/**
 * Web sessions: the access token travels in the Supabase SSR cookie (sb-<ref>-auth-token, base64
 * encoded session). The API must verify it exactly like a bearer token and must refuse
 * cross-site writes made with it (CSRF).
 */
import { describe, expect, it } from "vitest";
import * as me from "@/app/api/v1/me/route";
import * as childOne from "@/app/api/v1/children/[id]/route";
import { call, CHILD_A1, tokenFor, U } from "../support/api";

async function sessionCookie(userId: string, token?: string) {
  const access = token ?? (await tokenFor(userId));
  const session = {
    access_token: access, refresh_token: "local-test-refresh", token_type: "bearer",
    expires_in: 600, expires_at: Math.floor(Date.now() / 1000) + 600,
    user: { id: userId, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
  };
  // storage key for SUPABASE_URL http://127.0.0.1:59999 => "sb-127-auth-token"
  return `sb-127-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
}

describe("cookie sessions", () => {
  it("authenticates a valid cookie session", async () => {
    const r = await call(me.GET, { path: "/api/v1/me", headers: { cookie: await sessionCookie(U.ownerA) } });
    expect(r.status).toBe(200);
    expect(r.body.data.user.id).toBe(U.ownerA);
  });
  it("rejects a cookie carrying a forged token", async () => {
    const r = await call(me.GET, { path: "/api/v1/me", headers: { cookie: await sessionCookie(U.ownerA, "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.c2ln") } });
    expect(r.status).toBe(401);
  });
  it("refuses cross-site and origin-less writes with a cookie session", async () => {
    const cookie = await sessionCookie(U.ownerA);
    const body = { patronymic: "DEMO" };
    const evil = await call(childOne.PATCH, { method: "PATCH", path: "/", params: { id: CHILD_A1 }, body, headers: { cookie, origin: "https://evil.example" } });
    expect(evil.status).toBe(403);
    const none = await call(childOne.PATCH, { method: "PATCH", path: "/", params: { id: CHILD_A1 }, body, headers: { cookie } });
    expect(none.status).toBe(403);
    const same = await call(childOne.PATCH, { method: "PATCH", path: "/", params: { id: CHILD_A1 }, body, headers: { cookie, origin: "http://localhost:3000" } });
    expect(same.status).toBe(200);
  });
});
