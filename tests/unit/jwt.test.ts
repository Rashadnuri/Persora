import { SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { verifyAccessToken } from "@/server/auth/jwt";

const secret = new TextEncoder().encode(process.env.SUPABASE_JWT_SECRET);
const issuer = `${process.env.SUPABASE_URL}/auth/v1`;
const sub = "00000000-0000-0000-0000-0000000000a1";

function token(claims: Record<string, unknown>, opts: { key?: Uint8Array; iss?: string; aud?: string; exp?: string | number } = {}) {
  return new SignJWT({ role: "authenticated", aal: "aal1", ...claims })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(claims.sub ?? sub))
    .setIssuer(opts.iss ?? issuer)
    .setAudience(opts.aud ?? "authenticated")
    .setIssuedAt()
    .setExpirationTime(opts.exp ?? "5m")
    .sign(opts.key ?? secret);
}

describe("access token verification", () => {
  it("accepts a valid token and forwards only a minimal claim set", async () => {
    const actor = await verifyAccessToken(await token({ email: "a@demo.test", user_metadata: { role: "owner" }, app_metadata: { x: 1 } }));
    expect(actor.userId).toBe(sub);
    expect(actor.aal).toBe("aal1");
    expect(Object.keys(actor.claims).sort()).toEqual(["aal", "email", "exp", "role", "sub"]);
  });
  it("rejects a forged signature", async () => {
    await expect(verifyAccessToken(await token({}, { key: new TextEncoder().encode("x".repeat(40)) })))
      .rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  });
  it("rejects another issuer or audience", async () => {
    await expect(verifyAccessToken(await token({}, { iss: "https://evil.example/auth/v1" }))).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    await expect(verifyAccessToken(await token({}, { aud: "service" }))).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  });
  it("rejects expired tokens", async () => {
    await expect(verifyAccessToken(await token({}, { exp: Math.floor(Date.now() / 1000) - 60 })))
      .rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  });
  it("never accepts service_role or anon tokens as a user (no privilege escalation)", async () => {
    await expect(verifyAccessToken(await token({ role: "service_role" }))).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    await expect(verifyAccessToken(await token({ role: "anon" }))).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    await expect(verifyAccessToken(await token({ is_anonymous: true }))).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  });
  it("rejects alg=none tokens", async () => {
    const [h, p] = (await token({})).split(".");
    const none = `${Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url")}.${p}.`;
    void h;
    await expect(verifyAccessToken(none)).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  });
});
