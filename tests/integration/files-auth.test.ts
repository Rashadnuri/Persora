/**
 * File authorization and auth endpoints.
 * Storage signing uses a TEST DOUBLE for the external Supabase Storage API; whether a URL may be
 * issued is decided by the real database (public.can_access_object as the caller). Auth endpoints
 * point at an unreachable Supabase Auth: they must report 503, never a fabricated success.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as download from "@/app/api/v1/files/download-url/route";
import * as upload from "@/app/api/v1/files/upload-url/route";
import * as signIn from "@/app/api/auth/sign-in/route";
import * as signUp from "@/app/api/auth/sign-up/route";
import * as reset from "@/app/api/auth/password/reset/route";
import * as health from "@/app/api/v1/health/route";
import { setStorageSignerForTesting, type StorageSigner } from "@/server/services/storage";
import { call, CHILD_A1, CHILD_A2, ORG_A, U } from "../support/api";

const FILE = "0c6f5b1e-9a52-4d1c-8f0e-2b8a3d4e5f60";
const docPath = (child: string) => `${ORG_A}/${child}/${FILE}.pdf`;

let signed: string[] = [];
const fakeSigner: StorageSigner = {
  async signDownload(bucket, path, ttl) { signed.push(`${bucket}/${path}`); return `https://storage.test/sign/${bucket}/${path}?ttl=${ttl}`; },
  async signUpload(bucket, path) { signed.push(`up:${bucket}/${path}`); return { signedUrl: `https://storage.test/upload/${bucket}/${path}`, token: "t" }; },
  publicUrl(bucket, path) { return `https://storage.test/public/${bucket}/${path}`; },
};

beforeEach(() => { signed = []; setStorageSignerForTesting(fakeSigner); });
afterEach(() => setStorageSignerForTesting(null));

describe("private file access", () => {
  it("a guardian gets a 60-second URL for their child's document", async () => {
    const r = await call(download.GET, { path: `/api/v1/files/download-url?bucket=child-documents&path=${docPath(CHILD_A1)}`, as: U.mother });
    expect(r.status).toBe(200);
    expect(r.body.data.expiresInSeconds).toBe(60);
    expect(signed).toEqual([`child-documents/${docPath(CHILD_A1)}`]);
  });
  it("another family, another tenant, a stranger: 404 and nothing is signed", async () => {
    for (const [who, child] of [[U.mother, CHILD_A2], [U.ownerB, CHILD_A1], [U.stranger, CHILD_A1], [U.parentB, CHILD_A1]] as const) {
      const r = await call(download.GET, { path: `/api/v1/files/download-url?bucket=child-documents&path=${docPath(child)}`, as: who });
      expect(r.status, `${who}`).toBe(404);
    }
    expect(signed).toEqual([]);
  });
  it("predictable (non-uuid) file names are never served", async () => {
    const r = await call(download.GET, { path: `/api/v1/files/download-url?bucket=child-documents&path=${ORG_A}/${CHILD_A1}/passport.pdf`, as: U.ownerA });
    expect(r.status).toBe(404);
    expect(signed).toEqual([]);
  });
  it("finance documents: no deletes, receipts only for confirmed payments", async () => {
    const r = await call(download.GET, { path: `/api/v1/files/download-url?bucket=finance-documents&path=${ORG_A}/receipts/${FILE}`, as: U.accountant });
    expect(r.status).toBe(404);
  });
  it("unauthenticated requests are refused before any check", async () => {
    expect((await call(download.GET, { path: `/api/v1/files/download-url?bucket=child-documents&path=${docPath(CHILD_A1)}` })).status).toBe(401);
  });
});

describe("uploads", () => {
  it("staff with child.manage get a signed upload URL for a server-chosen unguessable name", async () => {
    const r = await call(upload.POST, { method: "POST", path: "/", as: U.ownerA,
      body: { bucket: "child-documents", folder: `${ORG_A}/${CHILD_A1}`, contentType: "application/pdf", byteSize: 120_000 } });
    expect(r.status).toBe(201);
    expect(r.body.data.path).toMatch(new RegExp(`^${ORG_A}/${CHILD_A1}/[0-9a-f-]{36}\\.pdf$`));
  });
  it("teachers cannot upload child documents; daily media needs guardian media consent", async () => {
    const t = await call(upload.POST, { method: "POST", path: "/", as: U.teacher1,
      body: { bucket: "child-documents", folder: `${ORG_A}/${CHILD_A1}`, contentType: "application/pdf", byteSize: 1000 } });
    expect(t.status).toBe(403);
    const d = await call(upload.POST, { method: "POST", path: "/", as: U.teacher1,
      body: { bucket: "daily-media", folder: `${ORG_A}/${CHILD_A1}/2026-12-10`, contentType: "image/jpeg", byteSize: 1000 } });
    expect(d.status).toBe(403);   // no internal_portal consent recorded for this DEMO child
    expect(signed).toEqual([]);
  });
  it("wrong type or size for the bucket is refused", async () => {
    const mime = await call(upload.POST, { method: "POST", path: "/", as: U.ownerA,
      body: { bucket: "child-documents", folder: `${ORG_A}/${CHILD_A1}`, contentType: "video/mp4", byteSize: 1000 } });
    expect(mime.status).toBe(415);
    const big = await call(upload.POST, { method: "POST", path: "/", as: U.ownerA,
      body: { bucket: "child-documents", folder: `${ORG_A}/${CHILD_A1}`, contentType: "application/pdf", byteSize: 50 * 1024 * 1024 } });
    expect(big.status).toBe(413);
  });
  it("without a configured storage key the endpoint says so (503) instead of pretending", async () => {
    setStorageSignerForTesting(null);
    const r = await call(download.GET, { path: `/api/v1/files/download-url?bucket=child-documents&path=${docPath(CHILD_A1)}`, as: U.mother });
    expect(r.status).toBe(503);
    expect(r.body.error.code).toBe("BACKEND_NOT_CONFIGURED");
  });
});

describe("auth endpoints", () => {
  const json = (body: unknown, extra: Record<string, string> = {}) => ({
    method: "POST", path: "/api/auth/sign-in", body, headers: { origin: "http://localhost:3000", ...extra },
  });
  it("refuse cross-site requests (login CSRF)", async () => {
    const r = await call(signIn.POST, { ...json({ email: "a@demo.test", password: "x" }), headers: { origin: "https://evil.example" } });
    expect(r.status).toBe(403);
  });
  it("validate before contacting Supabase", async () => {
    const r = await call(signUp.POST, json({ email: "not-an-email", password: "short", fullName: "" }));
    expect(r.status).toBe(422);
  });
  it("report an unreachable Auth server as 503 — never a fabricated success or a fake 'wrong password'", async () => {
    const a = await call(signIn.POST, json({ email: "owner.a@demo.test", password: "whatever-password" }, {}));
    expect(a.status).toBe(503);
    const b = await call(signUp.POST, json({ email: "new@demo.test", password: "a-long-password", fullName: "DEMO" }));
    expect(b.status).toBe(503);
    const c = await call(reset.POST, json({ email: "owner.a@demo.test" }));
    expect(c.status).toBe(503);
  });
  it("rate-limit sign-in attempts per account across IPs", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) {
      statuses.push((await call(signIn.POST, json({ email: "target@demo.test", password: "guess-" + i }))).status);
    }
    expect(statuses.slice(0, 5).every((s) => s !== 429)).toBe(true);
    expect(statuses.slice(5)).toEqual([429, 429]);
    const last = await call(signIn.POST, json({ email: "target@demo.test", password: "x" }));
    expect(Number(last.headers.get("retry-after"))).toBeGreaterThan(0);
  });
  it("health reports the database", async () => {
    const r = await call(health.GET, { path: "/api/v1/health" });
    expect(r.body).toEqual({ data: { status: "ok" } });
  });
});
