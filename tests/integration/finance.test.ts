/**
 * Finance through the API: invoice calculation, issue, partial payment, guardian-reported payment
 * (pending until confirmed), overpayment credit and its application, balances, void rules, MFA for
 * voiding payments, receipts and reconciliation. Amounts are integer minor units (qəpik).
 */
import { describe, expect, it } from "vitest";
import * as invoices from "@/app/api/v1/organizations/[orgId]/invoices/route";
import * as invoiceOne from "@/app/api/v1/invoices/[id]/route";
import * as invoiceLines from "@/app/api/v1/invoices/[id]/lines/route";
import * as invoiceIssue from "@/app/api/v1/invoices/[id]/issue/route";
import * as invoiceVoid from "@/app/api/v1/invoices/[id]/void/route";
import * as payments from "@/app/api/v1/organizations/[orgId]/payments/route";
import * as report from "@/app/api/v1/payments/report/route";
import * as confirm from "@/app/api/v1/payments/[id]/confirm/route";
import * as reject from "@/app/api/v1/payments/[id]/reject/route";
import * as voidPayment from "@/app/api/v1/payments/[id]/void/route";
import * as applyCredit from "@/app/api/v1/payments/[id]/apply-credit/route";
import * as receipt from "@/app/api/v1/payments/[id]/receipt/route";
import * as balance from "@/app/api/v1/children/[id]/balance/route";
import * as balances from "@/app/api/v1/organizations/[orgId]/balances/route";
import * as credits from "@/app/api/v1/organizations/[orgId]/credits/route";
import * as recon from "@/app/api/v1/organizations/[orgId]/finance/reconciliation/route";
import * as generate from "@/app/api/v1/organizations/[orgId]/invoices/generate/route";
import { BRANCH_A1, call, CHILD_A1, CHILD_A3, GUARDIAN_MOTHER, METHOD_A, ORG_A, U } from "../support/api";

const post = (h: unknown, path: string, params: Record<string, string>, as: string, body?: unknown, aal?: "aal1" | "aal2") =>
  call(h, { method: "POST", path, params, as, body, aal });

async function issuedInvoice(lines: { kind: string; description: string; quantity?: string; unitAmountMinor: number }[], childId = CHILD_A1) {
  const r = await post(invoices.POST, `/api/v1/organizations/${ORG_A}/invoices`, { orgId: ORG_A }, U.accountant,
    { childId, dueDate: "2026-12-20", lines, issue: true });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.data;
}

describe("invoice calculation", () => {
  it("computes totals in minor units with half-up rounding and a gapless number", async () => {
    const inv = await issuedInvoice([
      { kind: "tuition", description: "DEMO tuition", unitAmountMinor: 40000 },
      { kind: "fee", description: "DEMO materials", quantity: "1.5", unitAmountMinor: 333 },  // 499.5 -> 500
      { kind: "discount", description: "DEMO discount", unitAmountMinor: -2000 },
    ]);
    expect(inv).toMatchObject({ status: "issued", displayStatus: "open", subtotalMinor: 40500, discountMinor: 2000, totalMinor: 38500, paidMinor: 0, currency: "AZN" });
    expect(inv.number).toMatch(/^INV-\d{4}-\d{6}$/);
    expect(inv.lines.map((l: { amountMinor: number }) => l.amountMinor)).toEqual([40000, 500, -2000]);
  });

  it("drafts are editable; issued invoices are frozen", async () => {
    const d = await post(invoices.POST, `/api/v1/organizations/${ORG_A}/invoices`, { orgId: ORG_A }, U.accountant, { childId: CHILD_A3 });
    expect(d.status).toBe(201);
    const id = d.body.data.id;
    const l = await post(invoiceLines.POST, `/api/v1/invoices/${id}/lines`, { id }, U.accountant, { kind: "fee", description: "DEMO", unitAmountMinor: 1000 });
    expect(l.body.data.totalMinor).toBe(1000);
    const bad = await post(invoiceLines.POST, `/api/v1/invoices/${id}/lines`, { id }, U.accountant, { kind: "discount", description: "x", unitAmountMinor: 500 });
    expect(bad.status).toBe(422);
    expect((await post(invoiceIssue.POST, `/api/v1/invoices/${id}/issue`, { id }, U.accountant)).status).toBe(200);
    const frozen = await post(invoiceLines.POST, `/api/v1/invoices/${id}/lines`, { id }, U.accountant, { kind: "fee", description: "late", unitAmountMinor: 100 });
    expect(frozen.status).toBe(422);
    expect(frozen.body.error.details.rule).toBe("BH_INVOICE_IMMUTABLE");
    const del = await call(invoiceOne.DELETE, { method: "DELETE", path: `/api/v1/invoices/${id}`, params: { id }, as: U.accountant });
    expect(del.status).toBe(422);
  });

  it("teachers and guardians cannot create invoices", async () => {
    for (const who of [U.teacher1, U.mother]) {
      const r = await post(invoices.POST, `/api/v1/organizations/${ORG_A}/invoices`, { orgId: ORG_A }, who, { childId: CHILD_A1 });
      expect(r.status, who).toBe(403);
    }
  });
});

describe("payments, partial payments, overpayments and confirmation", () => {
  it("full lifecycle with consistent balances", async () => {
    const inv = await issuedInvoice([{ kind: "tuition", description: "DEMO tuition", unitAmountMinor: 30000 }]);
    const before = (await call(balance.GET, { path: "/", params: { id: CHILD_A1 }, as: U.accountant })).body.data;

    // 1) staff record a partial cash payment (accountant can confirm => confirmed with receipt)
    const p1 = await post(payments.POST, `/api/v1/organizations/${ORG_A}/payments`, { orgId: ORG_A }, U.accountant, {
      branchId: BRANCH_A1, childId: CHILD_A1, payerGuardianId: GUARDIAN_MOTHER, methodId: METHOD_A,
      amountMinor: 10000, paidOn: "2026-12-05", allocations: [{ invoiceId: inv.id, amountMinor: 10000 }],
    });
    expect(p1.status).toBe(201);
    expect(p1.body.data).toMatchObject({ status: "confirmed", allocatedMinor: 10000 });
    expect(p1.body.data.receiptNumber).toBeTruthy();
    let i = (await call(invoiceOne.GET, { path: "/", params: { id: inv.id }, as: U.accountant })).body.data;
    expect(i).toMatchObject({ paidMinor: 10000, balanceMinor: 20000, displayStatus: "partially_paid" });

    // 2) the mother reports a transfer: pending, does not change the balance
    const p2 = await post(report.POST, "/api/v1/payments/report", {}, U.mother, {
      childId: CHILD_A1, methodId: METHOD_A, amountMinor: 5000, paidOn: "2026-12-06", reference: "DEMO-TRF", invoiceId: inv.id,
    });
    expect(p2.status).toBe(201);
    expect(p2.body.data.status).toBe("pending_confirmation");
    i = (await call(invoiceOne.GET, { path: "/", params: { id: inv.id }, as: U.mother })).body.data;
    expect(i.paidMinor).toBe(10000);
    const pending = (await call(balance.GET, { path: "/", params: { id: CHILD_A1 }, as: U.mother })).body.data;
    expect(pending.pendingConfirmationMinor).toBe(before.pendingConfirmationMinor + 5000);

    // the guardian cannot confirm their own report; staff can
    expect((await post(confirm.POST, "/", { id: p2.body.data.id }, U.mother)).status).toBe(403);
    const c = await post(confirm.POST, "/", { id: p2.body.data.id }, U.accountant);
    expect(c.status).toBe(200);
    expect(c.body.data.status).toBe("confirmed");
    i = (await call(invoiceOne.GET, { path: "/", params: { id: inv.id }, as: U.accountant })).body.data;
    expect(i).toMatchObject({ paidMinor: 15000, balanceMinor: 15000 });

    // 3) a rejected report never counts
    const p3 = await post(report.POST, "/api/v1/payments/report", {}, U.mother, {
      childId: CHILD_A1, methodId: METHOD_A, amountMinor: 999, paidOn: "2026-12-06", invoiceId: inv.id,
    });
    const rj = await post(reject.POST, "/", { id: p3.body.data.id }, U.accountant, { reason: "DEMO not received" });
    expect(rj.body.data.status).toBe("rejected");
    expect((await post(confirm.POST, "/", { id: p3.body.data.id }, U.accountant)).status).toBe(422);

    // 4) overpayment: 20000 against a 15000 balance -> 5000 credit
    const p4 = await post(payments.POST, `/api/v1/organizations/${ORG_A}/payments`, { orgId: ORG_A }, U.accountant, {
      branchId: BRANCH_A1, childId: CHILD_A1, payerGuardianId: GUARDIAN_MOTHER, methodId: METHOD_A,
      amountMinor: 20000, paidOn: "2026-12-07", allocations: [{ invoiceId: inv.id, amountMinor: 15000 }],
    });
    expect(p4.status).toBe(201);
    i = (await call(invoiceOne.GET, { path: "/", params: { id: inv.id }, as: U.accountant })).body.data;
    expect(i).toMatchObject({ paidMinor: 30000, balanceMinor: 0, displayStatus: "paid" });
    const cr = await call(credits.GET, { path: `/?childId=${CHILD_A1}`, params: { orgId: ORG_A }, as: U.accountant });
    expect(cr.body.data.find((x: { paymentId: string }) => x.paymentId === p4.body.data.id)?.unallocatedMinor).toBe(5000);

    // over-allocation is refused
    const over = await issuedInvoice([{ kind: "fee", description: "DEMO next", unitAmountMinor: 3000 }]);
    const tooMuch = await post(applyCredit.POST, "/", { id: p4.body.data.id }, U.accountant, { invoiceId: over.id, amountMinor: 6000 });
    expect(tooMuch.status).toBe(422);
    // apply 3000 of the credit to the next invoice
    const ap = await post(applyCredit.POST, "/", { id: p4.body.data.id }, U.accountant, { invoiceId: over.id, amountMinor: 3000 });
    expect(ap.status).toBe(201);
    expect(ap.body.data).toMatchObject({ paidMinor: 3000, displayStatus: "paid" });

    // 5) receipts exist only for confirmed payments; void requires MFA (aal2) and a reason
    const rc = await call(receipt.GET, { path: "/", params: { id: p1.body.data.id }, as: U.mother });
    expect(rc.status).toBe(200);
    expect(rc.body.data).toMatchObject({ amountMinor: 10000, unallocatedMinor: 0, status: "confirmed" });
    expect(rc.body.data.notice).toMatch(/does not collect/);
    expect((await call(receipt.GET, { path: "/", params: { id: p3.body.data.id }, as: U.accountant })).status).toBe(404);
    const v1 = await post(voidPayment.POST, "/", { id: p1.body.data.id }, U.accountant, { reason: "DEMO duplicate entry" });
    expect(v1.status).toBe(403);
    expect(v1.body.error.details.rule).toBe("BH_MFA_REQUIRED");
    const v2 = await post(voidPayment.POST, "/", { id: p1.body.data.id }, U.accountant, { reason: "DEMO duplicate entry" }, "aal2");
    expect(v2.status).toBe(200);
    expect(v2.body.data.status).toBe("voided");
    i = (await call(invoiceOne.GET, { path: "/", params: { id: inv.id }, as: U.accountant })).body.data;
    expect(i).toMatchObject({ paidMinor: 20000, balanceMinor: 10000 });
    // history is preserved: the voided payment's allocation is still listed
    expect(i.allocations.some((a: { paymentId: string; paymentStatus: string }) => a.paymentId === p1.body.data.id && a.paymentStatus === "voided")).toBe(true);

    // 6) an invoice with confirmed payments cannot be voided
    const vi = await post(invoiceVoid.POST, "/", { id: inv.id }, U.accountant, { reason: "DEMO mistake" });
    expect(vi.status).toBe(422);
    expect((await post(invoiceVoid.POST, "/", { id: inv.id }, U.accountant, { reason: "x" })).status).toBe(422);

    // 7) the ledger reconciles
    const rec = await call(recon.GET, { path: "/", params: { orgId: ORG_A }, as: U.accountant });
    expect(rec.status).toBe(200);
    expect(rec.body.data).toEqual({ consistent: true, issues: [] });
  });

  it("guardians see balances only with finance access", async () => {
    expect((await call(balance.GET, { path: "/", params: { id: CHILD_A1 }, as: U.mother })).status).toBe(200);
    expect((await call(balance.GET, { path: "/", params: { id: CHILD_A1 }, as: U.grandma })).status).toBe(404);
    const list = await call(balances.GET, { path: "/?onlyOverdue=false&sort=-outstanding_minor", params: { orgId: ORG_A }, as: U.accountant });
    expect(list.status).toBe(200);
    expect(list.body.meta.total).toBeGreaterThan(0);
  });
});

describe("recurring monthly invoices", () => {
  it("generates once per enrollment and month, with the sibling discount", async () => {
    const body = { period: "2027-01-01", issue: true };
    const g1 = await post(generate.POST, "/", { orgId: ORG_A }, U.accountant, body);
    expect(g1.status).toBe(200);
    expect(g1.body.data.created).toBeGreaterThan(0);
    const g2 = await post(generate.POST, "/", { orgId: ORG_A }, U.accountant, body);
    expect(g2.body.data).toEqual({ created: 0, issued: 0 });
    const janFor = async (childId: string) => {
      const list = await call(invoices.GET, { path: `/?childId=${childId}&sort=-created_at`, params: { orgId: ORG_A }, as: U.accountant });
      const jan = list.body.data.find((x: { periodStart: string | null }) => x.periodStart === "2027-01-01");
      return (await call(invoiceOne.GET, { path: "/", params: { id: jan.id }, as: U.accountant })).body.data;
    };
    // DEMO fee plan: 40000/month. A1 (born 2022) is the oldest sibling: full price.
    const a1 = await janFor(CHILD_A1);
    expect(a1).toMatchObject({ status: "issued", totalMinor: 40000, discountMinor: 0 });
    // A3 (born 2023) has an older enrolled sibling: automatic 10% (1000 bps) sibling discount.
    const a3 = await janFor(CHILD_A3);
    expect(a3).toMatchObject({ status: "issued", subtotalMinor: 40000, discountMinor: 4000, totalMinor: 36000 });
    expect(a3.lines.map((l: { kind: string; amountMinor: number }) => [l.kind, l.amountMinor])).toEqual([["tuition", 40000], ["discount", -4000]]);
    const bad = await post(generate.POST, "/", { orgId: ORG_A }, U.accountant, { period: "2027-01-15" });
    expect(bad.status).toBe(422);
    expect((await post(generate.POST, "/", { orgId: ORG_A }, U.teacher1, body)).status).toBe(403);
  });
});

describe("duplicate submissions", () => {
  it("the same request key returns the first payment instead of booking a second one", async () => {
    const inv = await issuedInvoice([{ kind: "tuition", description: "DEMO tuition", unitAmountMinor: 20000 }]);
    const body = {
      branchId: BRANCH_A1, childId: CHILD_A1, payerGuardianId: GUARDIAN_MOTHER, methodId: METHOD_A,
      amountMinor: 5000, paidOn: "2026-12-05", allocations: [{ invoiceId: inv.id, amountMinor: 5000 }],
      requestKey: "9a3f2b1c-0000-4000-8000-00000000d001",
    };
    const a = await post(payments.POST, "/", { orgId: ORG_A }, U.accountant, body);
    const b = await post(payments.POST, "/", { orgId: ORG_A }, U.accountant, body);
    expect(a.status, JSON.stringify(a.body)).toBe(201);
    expect(b.body.data.id).toBe(a.body.data.id);
    const after = (await call(invoiceOne.GET, { path: "/", params: { id: inv.id }, as: U.accountant })).body.data;
    expect(after.paidMinor).toBe(5000);
  });

  it("refuses future-dated and zero payments", async () => {
    const base = { branchId: BRANCH_A1, childId: CHILD_A1, payerGuardianId: GUARDIAN_MOTHER, methodId: METHOD_A, allocations: [] };
    const future = await post(payments.POST, "/", { orgId: ORG_A }, U.accountant, { ...base, amountMinor: 100, paidOn: "2099-01-01" });
    expect(future.status).toBe(422);
    const zero = await post(payments.POST, "/", { orgId: ORG_A }, U.accountant, { ...base, amountMinor: 0, paidOn: "2026-12-05" });
    expect(zero.status).toBe(422);
  });
});
