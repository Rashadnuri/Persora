import { readJson, route } from "@/server/http/handler";
import { AppError } from "@/server/http/errors";
import { pathId } from "@/server/http/params";
import { noContent, ok } from "@/server/http/response";
import * as children from "@/server/repositories/children";
import { optionalText } from "@/server/validation/common";
import { updateChildBody } from "@/server/validation/schemas";
import { z } from "zod";

/** GET /api/v1/children/:id — 404 when the caller may not see the child (no existence oracle). */
export const GET = route<{ id: string }>(async ({ params, db }) => {
  const id = pathId(params.id);
  const child = await db((tx) => children.getChild(tx, id));
  if (!child) throw new AppError("NOT_FOUND", "Child not found.");
  return ok(child);
});

/** PATCH /api/v1/children/:id — child.manage (RLS). Updating a row you cannot see changes nothing => 404. */
export const PATCH = route<{ id: string }>(async ({ req, params, db }) => {
  const id = pathId(params.id);
  const body = await readJson(req, updateChildBody);
  const child = await db(async (tx) => {
    const n = await children.updateChild(tx, id, body);
    if (n === 0) throw new AppError("NOT_FOUND", "Child not found.");
    return children.getChild(tx, id);
  });
  return ok(child);
});

const archiveBody = z.object({ reason: optionalText(500) });

/** DELETE /api/v1/children/:id — archives (soft delete, audited). Records are retained for finance/history. */
export const DELETE = route<{ id: string }>(async ({ req, params, db, requestId }) => {
  const id = pathId(params.id);
  const body = req.headers.get("content-type") ? await readJson(req, archiveBody) : { reason: undefined };
  await db((tx) => children.archive(tx, "children", id, body.reason));
  return noContent(requestId);
});
