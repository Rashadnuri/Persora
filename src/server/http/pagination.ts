import { z } from "zod";
import type { PageMeta } from "./response";

/**
 * List query conventions shared by every collection endpoint:
 *   ?page=1&pageSize=25&sort=-created_at&q=search
 * `sort` accepts only whitelisted keys (mapped to SQL columns by the repository), `-` = descending.
 */
export const MAX_PAGE_SIZE = 100;

export const pageQuery = {
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(25),
  q: z.string().trim().max(100).optional().transform((v) => (v ? v : undefined)),
};

export interface Sort<K extends string> {
  key: K;
  dir: "asc" | "desc";
}

export function sortParam<K extends string>(keys: readonly [K, ...K[]], fallback: `${"-" | ""}${NoInfer<K>}`) {
  const allowed = new Set<string>(keys);
  return z
    .string()
    .default(fallback)
    .transform((raw, ctx): Sort<K> => {
      const desc = raw.startsWith("-");
      const key = desc ? raw.slice(1) : raw;
      if (!allowed.has(key)) {
        ctx.addIssue({ code: "custom", message: `sort must be one of: ${[...allowed].join(", ")} (prefix - for descending)` });
        return z.NEVER;
      }
      return { key: key as K, dir: desc ? "desc" : "asc" };
    });
}

export function offsetOf(page: number, pageSize: number) {
  return (page - 1) * pageSize;
}

export function pageMeta(page: number, pageSize: number, total: number): PageMeta {
  return { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
}

/** Escapes LIKE wildcards in user search input. */
export function likePattern(q: string) {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** Splits rows carrying a `count(*) over ()` total into items + page metadata. */
export function paginate<T extends { total: number }>(rows: T[], page: number, pageSize: number) {
  const items = rows.map((row) => {
    const copy: Partial<T> = { ...row };
    delete copy.total;
    return copy as Omit<T, "total">;
  });
  return { items, meta: pageMeta(page, pageSize, rows[0]?.total ?? 0) };
}
