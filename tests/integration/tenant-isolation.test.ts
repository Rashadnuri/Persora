/**
 * Cross-tenant access through the real API (IDOR): organization B's owner, a parent of B and a
 * stranger must not read or change anything belonging to organization A — by listing, by guessing
 * ids, or by putting A's ids into B's requests.
 */
import { describe, expect, it } from "vitest";
import * as childrenList from "@/app/api/v1/organizations/[orgId]/children/route";
import * as childOne from "@/app/api/v1/children/[id]/route";
import * as childBalance from "@/app/api/v1/children/[id]/balance/route";
import * as invoices from "@/app/api/v1/organizations/[orgId]/invoices/route";
import * as invoiceOne from "@/app/api/v1/invoices/[id]/route";
import * as payments from "@/app/api/v1/organizations/[orgId]/payments/route";
import * as recon from "@/app/api/v1/organizations/[orgId]/finance/reconciliation/route";
import * as members from "@/app/api/v1/organizations/[orgId]/members/route";
import * as attendance from "@/app/api/v1/classrooms/[id]/attendance/route";
import * as me from "@/app/api/v1/me/route";
import {
  BRANCH_A1, BRANCH_B1, call, CHILD_A1, CHILD_B1, GUARDIAN_MOTHER, METHOD_A, ORG_A, ORG_B, ROOM_A1, tokenFor, U,
} from "../support/api";

describe("authentication is required and verified", () => {
  it("no token => 401", async () => {
    const r = await call(me.GET, { path: "/api/v1/me" });
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe("UNAUTHENTICATED");
    expect(r.body.error.requestId).toBeTruthy();
  });
  it("forged or service_role tokens => 401", async () => {
    expect((await call(me.GET, { path: "/api/v1/me", token: "a.b.c" })).status).toBe(401);
    const svc = await tokenFor(U.ownerA, { role: "service_role" });
    expect((await call(me.GET, { path: "/api/v1/me", token: svc })).status).toBe(401);
  });
  it("roles come from the database, not the token", async () => {
    const r = await call(me.GET, { path: "/api/v1/me", as: U.ownerA });
    expect(r.status).toBe(200);
    expect(r.body.data.memberships).toHaveLength(1);
    expect(r.body.data.memberships[0]).toMatchObject({ organizationId: ORG_A });
    expect(r.body.data.memberships[0].roles.map((x: { role: string }) => x.role)).toEqual(["owner"]);
    const s = await call(me.GET, { path: "/api/v1/me", as: U.unverified });
    expect(s.body.data).toMatchObject({ memberships: [], guardianships: [], platformRoles: [] });
  });
});

describe("organization B cannot reach organization A", () => {
  it("lists are empty", async () => {
    for (const [h, path] of [
      [childrenList.GET, `/api/v1/organizations/${ORG_A}/children`],
      [invoices.GET, `/api/v1/organizations/${ORG_A}/invoices`],
      [payments.GET, `/api/v1/organizations/${ORG_A}/payments`],
      [members.GET, `/api/v1/organizations/${ORG_A}/members`],
    ] as const) {
      const r = await call(h, { path, params: { orgId: ORG_A }, as: U.ownerB });
      expect(r.status, path).toBe(200);
      expect(r.body.data, path).toEqual([]);
      expect(r.body.meta.total, path).toBe(0);
    }
  });

  it("guessed ids answer 404, not 403 (no existence oracle)", async () => {
    expect((await call(childOne.GET, { path: `/api/v1/children/${CHILD_A1}`, params: { id: CHILD_A1 }, as: U.ownerB })).status).toBe(404);
    expect((await call(childBalance.GET, { path: `/api/v1/children/${CHILD_A1}/balance`, params: { id: CHILD_A1 }, as: U.ownerB })).status).toBe(404);
    expect((await call(childOne.GET, { path: `/api/v1/children/${CHILD_A1}`, params: { id: CHILD_A1 }, as: U.stranger })).status).toBe(404);
    expect((await call(childOne.GET, { path: `/api/v1/children/${CHILD_A1}`, params: { id: CHILD_A1 }, as: U.parentB })).status).toBe(404);
  });

  it("cannot modify A's child", async () => {
    const r = await call(childOne.PATCH, {
      method: "PATCH", path: `/api/v1/children/${CHILD_A1}`, params: { id: CHILD_A1 }, as: U.ownerB, body: { firstName: "Hacked" },
    });
    expect(r.status).toBe(404);
    const own = await call(childOne.GET, { path: `/api/v1/children/${CHILD_A1}`, params: { id: CHILD_A1 }, as: U.ownerA });
    expect(own.body.data.firstName).not.toBe("Hacked");
    const del = await call(childOne.DELETE, { method: "DELETE", path: `/api/v1/children/${CHILD_A1}`, params: { id: CHILD_A1 }, as: U.ownerB });
    expect(del.status).toBe(404);
  });

  it("cannot create a child inside A, even naming its own branch", async () => {
    const r = await call(childrenList.POST, {
      method: "POST", path: `/api/v1/organizations/${ORG_A}/children`, params: { orgId: ORG_A }, as: U.ownerB,
      body: { branchId: BRANCH_A1, firstName: "X", lastName: "Y", birthDate: "2022-01-01" },
    });
    expect(r.status).toBe(403);
    const mixed = await call(childrenList.POST, {
      method: "POST", path: `/api/v1/organizations/${ORG_A}/children`, params: { orgId: ORG_A }, as: U.ownerB,
      body: { branchId: BRANCH_B1, firstName: "X", lastName: "Y", birthDate: "2022-01-01" },
    });
    expect([403, 422]).toContain(mixed.status);
  });

  it("cannot bill or record money against A", async () => {
    const inv = await call(invoices.POST, {
      method: "POST", path: `/api/v1/organizations/${ORG_B}/invoices`, params: { orgId: ORG_B }, as: U.ownerB,
      body: { childId: CHILD_A1, lines: [{ kind: "fee", description: "x", unitAmountMinor: 100 }] },
    });
    expect([403, 404]).toContain(inv.status);
    const pay = await call(payments.POST, {
      method: "POST", path: `/api/v1/organizations/${ORG_A}/payments`, params: { orgId: ORG_A }, as: U.ownerB,
      body: { branchId: BRANCH_A1, childId: CHILD_A1, payerGuardianId: GUARDIAN_MOTHER, methodId: METHOD_A, amountMinor: 100, paidOn: "2026-12-01" },
    });
    expect(pay.status).toBe(403);
    const rec = await call(recon.GET, { path: `/api/v1/organizations/${ORG_A}/finance/reconciliation`, params: { orgId: ORG_A }, as: U.ownerB });
    expect(rec.status).toBe(403);
  });

  it("cannot read or take A's attendance", async () => {
    const r = await call(attendance.GET, { path: `/api/v1/classrooms/${ROOM_A1}/attendance?date=2026-12-09`, params: { id: ROOM_A1 }, as: U.ownerB });
    expect(r.status).toBe(404);
    const w = await call(attendance.PUT, {
      method: "PUT", path: `/api/v1/classrooms/${ROOM_A1}/attendance`, params: { id: ROOM_A1 }, as: U.ownerB,
      body: { date: "2026-12-09", records: [{ childId: CHILD_A1, status: "absent" }] },
    });
    expect(w.status).toBe(404);
  });

  it("A's owner cannot see B either", async () => {
    expect((await call(childOne.GET, { path: `/api/v1/children/${CHILD_B1}`, params: { id: CHILD_B1 }, as: U.ownerA })).status).toBe(404);
    const inv = await call(invoiceOne.GET, { path: "/api/v1/invoices/x", params: { id: "not-a-uuid" }, as: U.ownerA });
    expect(inv.status).toBe(404);
  });
});
