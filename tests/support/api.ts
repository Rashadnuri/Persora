import { SignJWT } from "jose";
import { NextRequest } from "next/server";

/**
 * Integration helpers: calls the real route handlers with real HTTP requests. Each handler connects
 * to the local test database as presora_app and runs under RLS as the caller of the token.
 * Tokens are signed with the LOCAL test secret (tests/support/env.ts), the same way Supabase Auth
 * signs them; nothing about the caller's role is put in the token.
 */
export const U = {
  ownerA: "00000000-0000-0000-0000-0000000000a1",
  teacher1: "00000000-0000-0000-0000-0000000000a2",
  teacher2: "00000000-0000-0000-0000-0000000000a3",
  accountant: "00000000-0000-0000-0000-0000000000a4",
  adminA: "00000000-0000-0000-0000-0000000000a5",
  admissions: "00000000-0000-0000-0000-0000000000a6",
  ownerB: "00000000-0000-0000-0000-0000000000b1",
  mother: "00000000-0000-0000-0000-0000000000c1",
  grandma: "00000000-0000-0000-0000-0000000000c2",
  parentB: "00000000-0000-0000-0000-0000000000c3",
  stranger: "00000000-0000-0000-0000-0000000000e1",
  unverified: "00000000-0000-0000-0000-0000000000e2",
  superAdmin: "00000000-0000-0000-0000-0000000000f1",
} as const;

export const EMAIL: Record<string, string> = {
  [U.stranger]: "stranger@demo.test",
  [U.unverified]: "unverified@demo.test",
};

export const ORG_A = "10000000-0000-0000-0000-00000000000a";
export const ORG_B = "10000000-0000-0000-0000-00000000000b";
export const BRANCH_A1 = "20000000-0000-0000-0000-00000000000a";
export const BRANCH_B1 = "20000000-0000-0000-0000-00000000000b";
export const ROOM_A1 = "40000000-0000-0000-0000-0000000000a1";
export const ROOM_A2 = "40000000-0000-0000-0000-0000000000a2";
export const CHILD_A1 = "50000000-0000-0000-0000-0000000000a1";
export const CHILD_A2 = "50000000-0000-0000-0000-0000000000a2";
export const CHILD_A3 = "50000000-0000-0000-0000-0000000000a3";
export const CHILD_B1 = "50000000-0000-0000-0000-0000000000b1";
export const GUARDIAN_MOTHER = "60000000-0000-0000-0000-0000000000c1";
export const METHOD_A = "70000000-0000-0000-0000-0000000000a1";
export const METHOD_B = "70000000-0000-0000-0000-0000000000b1";

export async function tokenFor(userId: string, opts: { aal?: "aal1" | "aal2"; email?: string; role?: string } = {}) {
  return new SignJWT({ role: opts.role ?? "authenticated", aal: opts.aal ?? "aal1", email: opts.email ?? EMAIL[userId] })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuer(`${process.env.SUPABASE_URL}/auth/v1`)
    .setAudience("authenticated")
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(new TextEncoder().encode(process.env.SUPABASE_JWT_SECRET));
}

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

export interface Call {
  method?: string;
  path: string;
  params?: Record<string, string>;
  body?: unknown;
  as?: string;            // user id: a bearer token is minted for them
  token?: string;         // explicit raw token
  aal?: "aal1" | "aal2";
  headers?: Record<string, string>;
  ip?: string;
}

export interface ApiResult<T = any> {  // eslint-disable-line @typescript-eslint/no-explicit-any
  status: number;
  headers: Headers;
  body: T;
}

let ipCounter = 0;

export async function call<T = any>(handler: unknown, c: Call): Promise<ApiResult<T>> {  // eslint-disable-line @typescript-eslint/no-explicit-any
  const headers: Record<string, string> = {
    // distinct client IP per call unless pinned, so unrelated tests don't share rate-limit buckets
    "x-forwarded-for": c.ip ?? `198.18.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`,
    ...(c.headers ?? {}),
  };
  if (c.as) headers.authorization = `Bearer ${await tokenFor(c.as, { aal: c.aal })}`;
  if (c.token) headers.authorization = `Bearer ${c.token}`;
  if (c.body !== undefined) headers["content-type"] ??= "application/json";
  const req = new NextRequest(new URL(c.path, "http://localhost:3000"), {
    method: c.method ?? "GET",
    headers,
    body: c.body === undefined ? undefined : typeof c.body === "string" ? c.body : JSON.stringify(c.body),
  });
  const res = await (handler as Handler)(req, { params: Promise.resolve(c.params ?? {}) });
  const text = await res.text();
  return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null };
}
