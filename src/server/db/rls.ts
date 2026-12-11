import "server-only";
import { getSql, type Tx } from "./client";
import type { Actor } from "../auth/actor";

/**
 * Runs `fn` in a transaction that is subject to Row Level Security exactly like a Supabase client:
 *   SET LOCAL ROLE authenticated|anon
 *   request.jwt.claims = the claims of a token the server has VERIFIED (never client-supplied JSON)
 * Every repository query must go through this; there is intentionally no un-scoped query helper.
 */
export async function withRls<T>(actor: Actor | null, requestId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const sql = getSql();
  const claims = actor ? JSON.stringify(actor.claims) : JSON.stringify({ role: "anon" });
  const sub = actor?.userId ?? "";
  const headers = JSON.stringify({ "x-request-id": requestId });
  const result = await sql.begin(async (tx) => {
    await tx`
      select set_config('request.jwt.claims', ${claims}, true),
             set_config('request.jwt.claim.sub', ${sub}, true),
             set_config('request.headers', ${headers}, true),
             set_config('statement_timeout', '15s', true)`;
    // role names are fixed literals, never interpolated from input
    if (actor) await tx`set local role authenticated`;
    else await tx`set local role anon`;
    return fn(tx);
  });
  return result as T;
}
