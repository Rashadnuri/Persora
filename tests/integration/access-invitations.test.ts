/** Organization registration, invitations and role management: no privilege escalation. */
import { describe, expect, it } from "vitest";
import * as orgs from "@/app/api/v1/organizations/route";
import * as invitations from "@/app/api/v1/organizations/[orgId]/invitations/route";
import * as accept from "@/app/api/v1/invitations/accept/route";
import * as revokeInv from "@/app/api/v1/invitations/[id]/route";
import * as roles from "@/app/api/v1/organizations/[orgId]/members/[memberId]/roles/route";
import * as members from "@/app/api/v1/organizations/[orgId]/members/route";
import * as me from "@/app/api/v1/me/route";
import * as childrenList from "@/app/api/v1/organizations/[orgId]/children/route";
import { call, ORG_A, ORG_B, U } from "../support/api";

const post = (h: unknown, params: Record<string, string>, as: string, body?: unknown) =>
  call(h, { method: "POST", path: "/", params, as, body });

describe("organization registration", () => {
  it("requires a verified account", async () => {
    const r = await post(orgs.POST, {}, U.unverified, { slug: "demo-unverified", displayName: "DEMO", branchName: "DEMO" });
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe("EMAIL_NOT_VERIFIED");
  });
  it("makes the creator owner of a pending organization; slugs are unique", async () => {
    const r = await post(orgs.POST, {}, U.stranger, { slug: "demo-new-kg", displayName: "DEMO New", branchName: "DEMO Main" });
    expect(r.status).toBe(201);
    expect(r.body.data.status).toBe("pending_verification");
    const m = await call(me.GET, { path: "/", as: U.stranger });
    const mine = m.body.data.memberships.find((x: { organizationId: string }) => x.organizationId === r.body.data.id);
    expect(mine.roles.map((x: { role: string }) => x.role)).toEqual(["owner"]);
    const dup = await post(orgs.POST, {}, U.ownerB, { slug: "demo-new-kg", displayName: "DEMO Dup", branchName: "DEMO Dup" });
    expect(dup.status).toBe(409);
    const badSlug = await post(orgs.POST, {}, U.ownerB, { slug: "Bad Slug!", displayName: "DEMO Bad", branchName: "DEMO Bad" });
    expect(badSlug.status).toBe(422);
  });
});

describe("roles", () => {
  it("nobody can grant themselves a role", async () => {
    const m = await call(members.GET, { path: "/", params: { orgId: ORG_A }, as: U.adminA });
    const self = m.body.data.find((x: { userId: string }) => x.userId === U.adminA);
    const r = await post(roles.POST, { orgId: ORG_A, memberId: self.memberId }, U.adminA, { role: "owner" });
    expect(r.status).toBe(403);
  });
  it("an admin cannot create owners; a teacher cannot grant anything", async () => {
    const m = await call(members.GET, { path: "/", params: { orgId: ORG_A }, as: U.ownerA });
    const teacher = m.body.data.find((x: { userId: string }) => x.userId === U.teacher1);
    expect((await post(roles.POST, { orgId: ORG_A, memberId: teacher.memberId }, U.adminA, { role: "owner" })).status).toBe(403);
    const tm = await call(members.GET, { path: "/", params: { orgId: ORG_A }, as: U.teacher1 });
    expect(tm.body.data.every((x: { userId: string }) => x.userId === U.teacher1)).toBe(true);   // no staff.read
    expect((await post(roles.POST, { orgId: ORG_A, memberId: teacher.memberId }, U.teacher1, { role: "admin" })).status).toBe(403);
  });
  it("another organization's owner cannot grant roles in A", async () => {
    const m = await call(members.GET, { path: "/", params: { orgId: ORG_A }, as: U.ownerA });
    const teacher = m.body.data.find((x: { userId: string }) => x.userId === U.teacher1);
    expect((await post(roles.POST, { orgId: ORG_A, memberId: teacher.memberId }, U.ownerB, { role: "admin" })).status).toBe(403);
  });
});

describe("invitations", () => {
  it("staff invitation: token returned once, accepted only by the verified invitee", async () => {
    const inv = await post(invitations.POST, { orgId: ORG_A }, U.ownerA, { kind: "staff", email: "unverified@demo.test", role: "teacher" });
    expect(inv.status).toBe(201);
    expect(inv.body.data.token).toMatch(/^[0-9a-f]{64}$/);
    const listed = await call(invitations.GET, { path: "/", params: { orgId: ORG_A }, as: U.ownerA });
    expect(JSON.stringify(listed.body.data)).not.toContain(inv.body.data.token);
    expect(JSON.stringify(listed.body.data)).not.toMatch(/token/i);

    // the right address but unverified: refused
    const unv = await post(accept.POST, {}, U.unverified, { token: inv.body.data.token });
    expect(unv.status).toBe(403);
    // a different (verified) user holding the token: refused
    const wrong = await post(accept.POST, {}, U.stranger, { token: inv.body.data.token });
    expect([403, 422]).toContain(wrong.status);
    expect(wrong.body.error.details?.rule ?? wrong.body.error.code).toMatch(/MISMATCH|FORBIDDEN/);
    // a forged token: refused
    expect((await post(accept.POST, {}, U.stranger, { token: "0".repeat(64) })).status).toBe(422);
  });

  it("stranger invited as teacher joins with exactly that role and sees only what teachers see", async () => {
    const inv = await post(invitations.POST, { orgId: ORG_A }, U.ownerA, { kind: "staff", email: "stranger@demo.test", role: "assistant" });
    const ok = await post(accept.POST, {}, U.stranger, { token: inv.body.data.token });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ organizationId: ORG_A, kind: "staff" });
    const m = await call(me.GET, { path: "/", as: U.stranger });
    const a = m.body.data.memberships.find((x: { organizationId: string }) => x.organizationId === ORG_A);
    expect(a.roles.map((x: { role: string }) => x.role)).toEqual(["assistant"]);
    // an assistant has no classroom assignment yet => sees no children
    const kids = await call(childrenList.GET, { path: "/", params: { orgId: ORG_A }, as: U.stranger });
    expect(kids.body.data).toEqual([]);
    // the token cannot be reused
    expect((await post(accept.POST, {}, U.stranger, { token: inv.body.data.token })).status).toBe(422);
  });

  it("teachers, guardians and other tenants cannot invite; revoked invitations cannot be accepted", async () => {
    for (const who of [U.teacher1, U.mother, U.ownerB]) {
      const r = await post(invitations.POST, { orgId: ORG_A }, who, { kind: "staff", email: "x@demo.test", role: "teacher" });
      expect(r.status, who).toBe(403);
    }
    const admin = await post(invitations.POST, { orgId: ORG_A }, U.adminA, { kind: "staff", email: "y@demo.test", role: "owner" });
    expect(admin.status).toBe(403);
    const inv = await post(invitations.POST, { orgId: ORG_B }, U.ownerB, { kind: "staff", email: "stranger@demo.test", role: "teacher" });
    expect(inv.status).toBe(201);
    const del = await call(revokeInv.DELETE, { method: "DELETE", path: "/", params: { id: inv.body.data.invitationId }, as: U.ownerA });
    expect([403, 404]).toContain(del.status);
    expect((await call(revokeInv.DELETE, { method: "DELETE", path: "/", params: { id: inv.body.data.invitationId }, as: U.ownerB })).status).toBe(204);
    expect((await post(accept.POST, {}, U.stranger, { token: inv.body.data.token })).status).toBe(422);
  });
});
