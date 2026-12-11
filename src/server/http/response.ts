import { AppError } from "./errors";

/**
 * Standard envelope:
 *   success: { "data": …, "meta"?: { page, pageSize, total, … } }
 *   failure: { "error": { "code": "FORBIDDEN", "message": "…", "details"?: …, "requestId": "…" } }
 * Responses are never cached by shared caches.
 */
export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
}

const baseHeaders = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store, private",
  "x-content-type-options": "nosniff",
};

export function ok<T>(data: T, init?: { status?: number; meta?: Record<string, unknown> | PageMeta; requestId?: string }) {
  const body = init?.meta ? { data, meta: init.meta } : { data };
  return new Response(JSON.stringify(body), {
    status: init?.status ?? 200,
    headers: { ...baseHeaders, ...(init?.requestId ? { "x-request-id": init.requestId } : {}) },
  });
}

export function created<T>(data: T, requestId?: string) {
  return ok(data, { status: 201, requestId });
}

export function noContent(requestId?: string) {
  return new Response(null, { status: 204, headers: { "cache-control": "no-store", ...(requestId ? { "x-request-id": requestId } : {}) } });
}

export function fail(err: AppError, requestId: string) {
  const error: Record<string, unknown> = { code: err.code, message: err.message, requestId };
  if (err.details !== undefined) error.details = err.details;
  return new Response(JSON.stringify({ error }), {
    status: err.status,
    headers: { ...baseHeaders, "x-request-id": requestId, ...(err.headers ?? {}) },
  });
}
