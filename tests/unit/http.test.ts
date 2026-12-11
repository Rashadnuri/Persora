import { describe, expect, it } from "vitest";
import { safeNext } from "@/server/auth/redirect";
import { AppError, toAppError } from "@/server/http/errors";
import { assertSameOrigin, validate } from "@/server/http/handler";
import { likePattern, pageMeta, paginate, pageQuery, sortParam } from "@/server/http/pagination";
import { pathId } from "@/server/http/params";
import { clientIp } from "@/server/http/rate-limit";
import { fail, ok } from "@/server/http/response";
import { z } from "zod";

describe("error mapping", () => {
  it("maps RLS refusals to 403 without leaking the database message", () => {
    const e = toAppError({ code: "42501", message: 'new row violates row-level security policy for table "children"' });
    expect(e.code).toBe("FORBIDDEN");
    expect(e.status).toBe(403);
    expect(e.message).not.toMatch(/row-level|children/);
  });
  it("maps BH_* business errors with a stable rule", () => {
    const e = toAppError({ code: "P0001", message: "BH_ALLOCATION_EXCEEDS_BALANCE" });
    expect(e.code).toBe("BUSINESS_RULE");
    expect(e.status).toBe(422);
    expect(e.details).toEqual({ rule: "BH_ALLOCATION_EXCEEDS_BALANCE" });
    expect(toAppError({ code: "P0001", message: "BH_NOT_FOUND" }).status).toBe(404);
    expect(toAppError({ code: "42501", message: "BH_FORBIDDEN" }).status).toBe(403);
    expect(toAppError({ code: "P0001", message: "BH_MFA_REQUIRED" }).status).toBe(403);
  });
  it("maps constraint violations", () => {
    expect(toAppError({ code: "23505", message: "dup" }).status).toBe(409);
    expect(toAppError({ code: "23P01", message: "overlap" }).status).toBe(409);
    expect(toAppError({ code: "23503", message: "fk" }).status).toBe(422);
  });
  it("hides unexpected errors", () => {
    const e = toAppError(new Error("connection string postgres://secret@host"));
    expect(e.code).toBe("INTERNAL");
    expect(e.message).not.toMatch(/secret/);
  });
});

describe("response envelope", () => {
  it("wraps data and never allows caching", async () => {
    const res = ok({ a: 1 }, { meta: pageMeta(2, 10, 35) });
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(await res.json()).toEqual({ data: { a: 1 }, meta: { page: 2, pageSize: 10, total: 35, pageCount: 4 } });
  });
  it("formats errors with code, message and request id", async () => {
    const res = fail(new AppError("RATE_LIMITED", "slow down", undefined, { "retry-after": "7" }), "req-1");
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("7");
    expect(await res.json()).toEqual({ error: { code: "RATE_LIMITED", message: "slow down", requestId: "req-1" } });
  });
});

describe("pagination, sorting, search", () => {
  const schema = z.object({ ...pageQuery, sort: sortParam(["due_date", "created_at"] as const, "-created_at") });
  it("applies defaults and caps page size", () => {
    expect(validate(schema, {})).toEqual({ page: 1, pageSize: 25, q: undefined, sort: { key: "created_at", dir: "desc" } });
    expect(() => validate(schema, { pageSize: "1000" })).toThrow(AppError);
  });
  it("accepts only whitelisted sort keys", () => {
    expect(validate(schema, { sort: "due_date" }).sort).toEqual({ key: "due_date", dir: "asc" });
    expect(() => validate(schema, { sort: "-password; drop table x" })).toThrow(AppError);
  });
  it("escapes LIKE wildcards in search input", () => {
    expect(likePattern("50%_off\\")).toBe("%50\\%\\_off\\\\%");
  });
  it("strips window totals into page meta", () => {
    const { items, meta } = paginate([{ id: "a", total: 3 }, { id: "b", total: 3 }], 1, 2);
    expect(items).toEqual([{ id: "a" }, { id: "b" }]);
    expect(meta).toEqual({ page: 1, pageSize: 2, total: 3, pageCount: 2 });
  });
});

describe("request hardening", () => {
  it("malformed path ids are 404s", () => {
    expect(() => pathId("1 or 1=1")).toThrow(expect.objectContaining({ code: "NOT_FOUND" }));
    expect(pathId("50000000-0000-0000-0000-0000000000a1")).toBe("50000000-0000-0000-0000-0000000000a1");
  });
  it("refuses cross-site cookie-authenticated writes", () => {
    const req = (origin?: string) => new Request("http://localhost:3000/api/v1/x", {
      method: "POST", headers: origin ? { origin } : {},
    });
    expect(() => assertSameOrigin(req("https://evil.example"), "cookie", "http://localhost:3000")).toThrow(AppError);
    expect(() => assertSameOrigin(req(), "cookie", "http://localhost:3000")).toThrow(AppError);
    expect(() => assertSameOrigin(req("http://localhost:3000"), "cookie", "http://localhost:3000")).not.toThrow();
    expect(() => assertSameOrigin(req("https://evil.example"), "bearer", "http://localhost:3000")).not.toThrow();
  });
  it("trusts only the configured number of proxy hops in X-Forwarded-For", () => {
    const h = new Headers({ "x-forwarded-for": "6.6.6.6, 203.0.113.9" });
    expect(clientIp(h, 1)).toBe("203.0.113.9");   // the spoofable left part is ignored
    expect(clientIp(h, 2)).toBe("6.6.6.6");
    expect(clientIp(new Headers(), 1)).toBe("unknown");
  });
  it("allows only same-site relative redirect targets", () => {
    expect(safeNext("/valideyn")).toBe("/valideyn");
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext("https://evil.example")).toBe("/");
    expect(safeNext("/\\evil.example")).toBe("/");
    expect(safeNext(null)).toBe("/");
  });
});
