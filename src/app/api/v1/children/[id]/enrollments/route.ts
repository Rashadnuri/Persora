import { readJson, route } from "@/server/http/handler";
import { pathId } from "@/server/http/params";
import { created } from "@/server/http/response";
import * as children from "@/server/repositories/children";
import { enrollChildBody } from "@/server/validation/schemas";

/** POST /api/v1/children/:id/enrollments — checks capacity and overlapping enrollments in SQL. */
export const POST = route<{ id: string }>(async ({ req, params, db, requestId }) => {
  const id = pathId(params.id);
  const body = await readJson(req, enrollChildBody);
  return created(await db((tx) => children.enrollChild(tx, id, body)), requestId);
});
