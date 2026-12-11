import { z } from "zod";
import { readJson, readQuery, route } from "@/server/http/handler";
import { pageMeta, pageQuery } from "@/server/http/pagination";
import { ok } from "@/server/http/response";
import { queryBool } from "@/server/validation/common";

/**
 * GET  /api/v1/me/notifications?unread=1&page=&pageSize= — the caller's notifications (RLS: own rows only)
 *      meta.unread = unread count (used by the notification bell, polled by the web app).
 * POST /api/v1/me/notifications { ids?: uuid[], all?: true } — mark as read.
 */
const listQuery = z.object({ page: pageQuery.page, pageSize: pageQuery.pageSize, unread: queryBool.optional() });

export const GET = route(async ({ req, db }) => {
  const q = readQuery(req, listQuery);
  return db(async (tx) => {
    const rows = await tx<{ id: string; category: string; titleKey: string; params: unknown; link: string | null; readAt: Date | null; createdAt: Date; total: number }[]>`
      select id, category, title_key, params, link, read_at, created_at, count(*) over ()::int as total
      from public.notifications
      where (${q.unread ?? false} = false or read_at is null)
      order by created_at desc
      limit ${q.pageSize} offset ${(q.page - 1) * q.pageSize}`;
    const [u] = await tx<{ n: number }[]>`select count(*)::int as n from public.notifications where read_at is null`;
    return ok(rows.map(({ total: _t, ...r }) => r), { meta: { ...pageMeta(q.page, q.pageSize, rows[0]?.total ?? 0), unread: u?.n ?? 0 } });
  });
});

const markBody = z.object({ ids: z.array(z.guid()).max(200).optional(), all: z.literal(true).optional() })
  .refine((b) => b.all || (b.ids && b.ids.length > 0), "ids or all required");

export const POST = route(async ({ req, db }) => {
  const b = await readJson(req, markBody);
  const n = await db(async (tx) => {
    const r = b.all
      ? await tx`update public.notifications set read_at = now() where read_at is null`
      : await tx`update public.notifications set read_at = now() where read_at is null and id = any(${b.ids!}::uuid[])`;
    return r.count;
  });
  return ok({ marked: n });
});
