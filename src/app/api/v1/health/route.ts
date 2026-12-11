import { getSql } from "@/server/db/client";
import { route } from "@/server/http/handler";
import { ok } from "@/server/http/response";

/** GET /api/v1/health — liveness plus a database round trip. Reveals no configuration. */
export const GET = route(async () => {
  await getSql()`select 1`;
  return ok({ status: "ok" });
}, { auth: "optional" });
