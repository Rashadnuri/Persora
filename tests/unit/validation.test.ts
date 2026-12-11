import { describe, expect, it } from "vitest";
import { validate } from "@/server/http/handler";
import {
  acceptInvitationBody, createInvitationBody, createInvoiceBody, downloadUrlQuery, invoiceLineBody,
  recordPaymentBody, signUpBody, uploadUrlBody,
} from "@/server/validation/schemas";

const uuid = "50000000-0000-0000-0000-0000000000a1";

describe("money is integer minor units only", () => {
  it("rejects fractional and unsafe amounts", () => {
    const base = { branchId: uuid, methodId: uuid, paidOn: "2026-12-01" };
    expect(() => validate(recordPaymentBody, { ...base, amountMinor: 100.5 })).toThrow();
    expect(() => validate(recordPaymentBody, { ...base, amountMinor: 0 })).toThrow();
    expect(() => validate(recordPaymentBody, { ...base, amountMinor: -100 })).toThrow();
    expect(() => validate(recordPaymentBody, { ...base, amountMinor: 2 ** 60 })).toThrow();
    expect(() => validate(recordPaymentBody, { ...base, amountMinor: "100" })).toThrow();
    expect(validate(recordPaymentBody, { ...base, amountMinor: 40000 }).amountMinor).toBe(40000);
  });
  it("refuses allocations above the payment amount", () => {
    expect(() => validate(recordPaymentBody, {
      branchId: uuid, methodId: uuid, paidOn: "2026-12-01", amountMinor: 1000,
      allocations: [{ invoiceId: uuid, amountMinor: 600 }, { invoiceId: uuid, amountMinor: 600 }],
    })).toThrow();
  });
  it("carries line quantities as decimal strings, never floats", () => {
    expect(validate(invoiceLineBody, { kind: "fee", description: "x", quantity: "1.5", unitAmountMinor: 333 }).quantity).toBe("1.5");
    expect(validate(invoiceLineBody, { kind: "fee", description: "x", unitAmountMinor: 333 }).quantity).toBe("1");
    expect(() => validate(invoiceLineBody, { kind: "fee", description: "x", quantity: 1.5, unitAmountMinor: 333 })).toThrow();
    expect(() => validate(invoiceLineBody, { kind: "fee", description: "x", quantity: "1e3", unitAmountMinor: 333 })).toThrow();
  });
  it("defaults one-time invoices to drafts without lines", () => {
    expect(validate(createInvoiceBody, { childId: uuid })).toMatchObject({ lines: [], issue: false });
  });
});

describe("auth & access inputs", () => {
  it("never accepts a role on sign-up and blocks open redirects", () => {
    const parsed = validate(signUpBody, { email: "A@Example.com", password: "long-enough-pw", fullName: "Demo", role: "owner" });
    expect(parsed).not.toHaveProperty("role");
    expect(parsed.email).toBe("a@example.com");
    expect(() => validate(signUpBody, { email: "a@example.com", password: "long-enough-pw", fullName: "Demo", next: "//evil.example" })).toThrow();
    expect(() => validate(signUpBody, { email: "a@example.com", password: "short", fullName: "Demo" })).toThrow();
  });
  it("requires an address on invitations and a known role", () => {
    expect(() => validate(createInvitationBody, { kind: "staff", role: "teacher" })).toThrow();
    expect(() => validate(createInvitationBody, { kind: "staff", email: "t@example.com", role: "super_admin" })).toThrow();
    expect(validate(createInvitationBody, { kind: "guardian", phone: "+994501234567", guardianId: uuid }).kind).toBe("guardian");
  });
  it("accepts only well-formed invitation tokens", () => {
    expect(() => validate(acceptInvitationBody, { token: "abc" })).toThrow();
    expect(validate(acceptInvitationBody, { token: "a".repeat(64) }).token).toHaveLength(64);
  });
});

describe("file inputs", () => {
  it("rejects path traversal and unknown buckets", () => {
    expect(() => validate(downloadUrlQuery, { bucket: "child-documents", path: "../../etc/passwd" })).toThrow();
    expect(() => validate(downloadUrlQuery, { bucket: "child-documents", path: "org/../x.pdf" })).toThrow();
    expect(() => validate(downloadUrlQuery, { bucket: "secrets", path: "a/b.pdf" })).toThrow();
    expect(validate(downloadUrlQuery, { bucket: "child-documents", path: `${uuid}/${uuid}/${uuid}.pdf` }).bucket).toBe("child-documents");
  });
  it("restricts upload types and sizes", () => {
    expect(() => validate(uploadUrlBody, { bucket: "child-documents", folder: "a/b", contentType: "text/html", byteSize: 10 })).toThrow();
    expect(() => validate(uploadUrlBody, { bucket: "child-documents", folder: "a/b", contentType: "image/svg+xml", byteSize: 10 })).toThrow();
    expect(() => validate(uploadUrlBody, { bucket: "child-documents", folder: "../b", contentType: "application/pdf", byteSize: 10 })).toThrow();
  });
});
