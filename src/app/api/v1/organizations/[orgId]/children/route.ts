import { readJson, readQuery, route } from "@/server/http/handler";
import { paginate } from "@/server/http/pagination";
import { pathId } from "@/server/http/params";
import { created, ok } from "@/server/http/response";
import * as children from "@/server/repositories/children";
import { createChildBody, listChildrenQuery } from "@/server/validation/schemas";

/**
 * GET /api/v1/organizations/:orgId/children?page&pageSize&q&status&branchId&classroomId&sort
 * Teachers see only children of their classrooms, guardians only their own children (RLS).
 */
export const GET = route<{ orgId: string }>(async ({ req, params, db }) => {
  const orgId = pathId(params.orgId);
  const q = readQuery(req, listChildrenQuery);
  const rows = await db((tx) => children.listChildren(tx, orgId, q));
  const { items, meta } = paginate(rows, q.page, q.pageSize);
  return ok(items, { meta });
});

/** POST /api/v1/organizations/:orgId/children — requires child.manage on the branch (RLS). */
export const POST = route<{ orgId: string }>(async ({ req, params, db, requestId }) => {
  const orgId = pathId(params.orgId);
  const body = await readJson(req, createChildBody);
  const child = await db(async (tx) => {
    const id = await children.insertChild(tx, orgId, body);
    return children.getChild(tx, id);
  });
  return created(child, requestId);
});
