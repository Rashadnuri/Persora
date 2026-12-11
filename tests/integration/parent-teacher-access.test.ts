/** Guardians see only their linked children; teachers only their classrooms (enforced by RLS). */
import { describe, expect, it } from "vitest";
import * as childrenList from "@/app/api/v1/organizations/[orgId]/children/route";
import * as childOne from "@/app/api/v1/children/[id]/route";
import * as attendance from "@/app/api/v1/classrooms/[id]/attendance/route";
import * as invoices from "@/app/api/v1/organizations/[orgId]/invoices/route";
import * as me from "@/app/api/v1/me/route";
import { call, CHILD_A1, CHILD_A2, CHILD_A3, ORG_A, ROOM_A1, ROOM_A2, U } from "../support/api";

const ids = (rows: { id: string }[]) => rows.map((r) => r.id).sort();

describe("guardian access", () => {
  it("a mother sees exactly her two children", async () => {
    const r = await call(childrenList.GET, { path: `/api/v1/organizations/${ORG_A}/children`, params: { orgId: ORG_A }, as: U.mother });
    expect(r.status).toBe(200);
    expect(ids(r.body.data)).toEqual([CHILD_A1, CHILD_A3].sort());
    const m = await call(me.GET, { path: "/api/v1/me", as: U.mother });
    expect(m.body.data.guardianships.map((g: { childId: string }) => g.childId).sort()).toEqual([CHILD_A1, CHILD_A3].sort());
  });
  it("cannot open another family's child", async () => {
    const r = await call(childOne.GET, { path: `/api/v1/children/${CHILD_A2}`, params: { id: CHILD_A2 }, as: U.mother });
    expect(r.status).toBe(404);
  });
  it("a grandmother without finance access sees the child but no invoices", async () => {
    const c = await call(childOne.GET, { path: `/api/v1/children/${CHILD_A1}`, params: { id: CHILD_A1 }, as: U.grandma });
    expect(c.status).toBe(200);
    const inv = await call(invoices.GET, { path: `/api/v1/organizations/${ORG_A}/invoices`, params: { orgId: ORG_A }, as: U.grandma });
    expect(inv.body.data).toEqual([]);
  });
  it("guardians cannot edit children or take attendance", async () => {
    const p = await call(childOne.PATCH, { method: "PATCH", path: `/api/v1/children/${CHILD_A1}`, params: { id: CHILD_A1 }, as: U.mother, body: { firstName: "Z" } });
    expect(p.status).toBe(404);
    const a = await call(attendance.PUT, {
      method: "PUT", path: `/api/v1/classrooms/${ROOM_A1}/attendance`, params: { id: ROOM_A1 }, as: U.mother,
      body: { date: "2026-12-10", records: [{ childId: CHILD_A1, status: "present" }] },
    });
    expect([403, 404]).toContain(a.status);
  });
});

describe("teacher access", () => {
  it("a teacher sees only the children of their classroom", async () => {
    const r = await call(childrenList.GET, { path: `/api/v1/organizations/${ORG_A}/children`, params: { orgId: ORG_A }, as: U.teacher1 });
    expect(ids(r.body.data)).toEqual([CHILD_A1, CHILD_A3].sort());
    const other = await call(childOne.GET, { path: `/api/v1/children/${CHILD_A2}`, params: { id: CHILD_A2 }, as: U.teacher1 });
    expect(other.status).toBe(404);
  });
  it("takes attendance for own classroom; roster reflects it", async () => {
    const w = await call(attendance.PUT, {
      method: "PUT", path: `/api/v1/classrooms/${ROOM_A1}/attendance`, params: { id: ROOM_A1 }, as: U.teacher1,
      body: { date: "2026-12-10", records: [{ childId: CHILD_A1, status: "present" }, { childId: CHILD_A3, status: "sick", note: "DEMO" }] },
    });
    expect(w.status).toBe(200);
    expect(w.body.data.saved).toBe(2);
    const statuses = Object.fromEntries(w.body.data.roster.map((x: { childId: string; status: string }) => [x.childId, x.status]));
    expect(statuses).toEqual({ [CHILD_A1]: "present", [CHILD_A3]: "sick" });
    // idempotent re-submit
    const again = await call(attendance.PUT, {
      method: "PUT", path: `/api/v1/classrooms/${ROOM_A1}/attendance`, params: { id: ROOM_A1 }, as: U.teacher1,
      body: { date: "2026-12-10", records: [{ childId: CHILD_A1, status: "late" }] },
    });
    expect(again.status).toBe(200);
  });
  it("cannot record a child of another classroom under their own (IDOR)", async () => {
    const r = await call(attendance.PUT, {
      method: "PUT", path: `/api/v1/classrooms/${ROOM_A1}/attendance`, params: { id: ROOM_A1 }, as: U.teacher1,
      body: { date: "2026-12-10", records: [{ childId: CHILD_A2, status: "absent" }] },
    });
    expect(r.status).toBe(422);
    expect(r.body.error.details.rule).toBe("BH_CHILD_NOT_IN_CLASSROOM");
  });
  it("cannot open another classroom's register", async () => {
    const g = await call(attendance.GET, { path: `/api/v1/classrooms/${ROOM_A2}/attendance?date=2026-12-10`, params: { id: ROOM_A2 }, as: U.teacher1 });
    expect(g.status).toBe(404);
  });
  it("sees no finance", async () => {
    const r = await call(invoices.GET, { path: `/api/v1/organizations/${ORG_A}/invoices`, params: { orgId: ORG_A }, as: U.teacher1 });
    expect(r.body.data).toEqual([]);
  });
  it("rejects malformed input with field-level details", async () => {
    const r = await call(attendance.PUT, {
      method: "PUT", path: `/api/v1/classrooms/${ROOM_A1}/attendance`, params: { id: ROOM_A1 }, as: U.teacher1,
      body: { date: "10.12.2026", records: [] },
    });
    expect(r.status).toBe(422);
    expect(r.body.error.details.map((d: { path: string }) => d.path).sort()).toEqual(["date", "records"]);
    const t = await call(attendance.PUT, {
      method: "PUT", path: `/api/v1/classrooms/${ROOM_A1}/attendance`, params: { id: ROOM_A1 }, as: U.teacher1,
      body: "date=x", headers: { "content-type": "text/plain" },
    });
    expect(t.status).toBe(415);
  });
});
