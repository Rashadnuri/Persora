import { route } from "@/server/http/handler";
import { ok } from "@/server/http/response";
import { getMe } from "@/server/services/me";

/** GET /api/v1/me — the caller, their memberships/roles, guardianships and platform roles (from the DB). */
export const GET = route(async ({ actor, db }) => ok(await db((tx) => getMe(tx, actor))));
