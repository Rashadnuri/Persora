import "server-only";
import { createRemoteJWKSet, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from "jose";
import { z } from "zod";
import { getEnv } from "../env";
import { AppError } from "../http/errors";
import type { Actor } from "./actor";

const payloadSchema = z.object({
  sub: z.guid(),
  role: z.literal("authenticated"),           // refuses anon and service_role tokens outright
  aal: z.enum(["aal1", "aal2"]).default("aal1"),
  email: z.string().max(320).optional(),
  session_id: z.guid().optional(),
  is_anonymous: z.boolean().optional(),
  exp: z.number().int(),
});

let jwks: JWTVerifyGetKey | null = null;

/**
 * Verifies a Supabase access token: signature (HS256 project secret, or the project's JWKS for
 * asymmetric keys), issuer, audience and expiry. Nothing in an unverified token is ever trusted,
 * and roles are never taken from the token — they are resolved in the database from memberships.
 */
export async function verifyAccessToken(token: string): Promise<Actor> {
  const env = getEnv();
  const issuer = `${env.SUPABASE_URL.replace(/\/$/, "")}/auth/v1`;
  let payload: JWTPayload;
  try {
    if (env.SUPABASE_JWT_SECRET) {
      ({ payload } = await jwtVerify(token, new TextEncoder().encode(env.SUPABASE_JWT_SECRET), {
        algorithms: ["HS256"], issuer, audience: "authenticated", clockTolerance: 5,
      }));
    } else {
      jwks ??= createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`), { cooldownDuration: 60_000 });
      ({ payload } = await jwtVerify(token, jwks, {
        algorithms: ["ES256", "RS256"], issuer, audience: "authenticated", clockTolerance: 5,
      }));
    }
  } catch {
    throw new AppError("UNAUTHENTICATED", "The session is invalid or has expired.");
  }
  const parsed = payloadSchema.safeParse(payload);
  if (!parsed.success || parsed.data.is_anonymous) {
    throw new AppError("UNAUTHENTICATED", "The session is invalid or has expired.");
  }
  const p = parsed.data;
  return {
    userId: p.sub,
    email: p.email ?? null,
    aal: p.aal,
    sessionId: p.session_id ?? null,
    claims: {
      sub: p.sub, role: "authenticated", aal: p.aal, exp: p.exp,
      ...(p.email ? { email: p.email } : {}),
      ...(p.session_id ? { session_id: p.session_id } : {}),
    },
  };
}
