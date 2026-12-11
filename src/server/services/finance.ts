import "server-only";
import type { Tx } from "../db/client";
import { AppError } from "../http/errors";
import * as repo from "../repositories/finance";

/**
 * Creates a draft invoice with its lines in ONE transaction: either the whole draft exists with
 * every line (amounts computed in SQL as round(quantity × unit) in minor units) or nothing does.
 */
export async function createInvoice(tx: Tx, input: {
  childId: string; periodStart?: string; periodEnd?: string; dueDate?: string; notes?: string;
  lines?: { kind: string; description: string; quantity: string; unitAmountMinor: number; feePlanId?: string; discountId?: string }[];
  issue?: boolean;
}) {
  const id = await repo.createDraftInvoice(tx, input);
  for (const line of input.lines ?? []) await repo.addInvoiceLine(tx, id, line);
  if (input.issue) await repo.issueInvoice(tx, id);
  return mustGetInvoice(tx, id);
}

export async function mustGetInvoice(tx: Tx, id: string) {
  const inv = await repo.getInvoice(tx, id);
  if (!inv) throw new AppError("NOT_FOUND", "Invoice not found.");
  return inv;
}

export async function mustGetPayment(tx: Tx, id: string) {
  const p = await repo.getPayment(tx, id);
  if (!p) throw new AppError("NOT_FOUND", "Payment not found.");
  return p;
}

/**
 * Receipt document data. Receipts exist only for payments confirmed by staff (the platform never
 * collects money itself); a voided payment's receipt is returned marked as voided.
 */
export async function getReceipt(tx: Tx, paymentId: string) {
  const p = await mustGetPayment(tx, paymentId);
  if (!p.receiptNumber || (p.status !== "confirmed" && p.status !== "voided")) {
    throw new AppError("NOT_FOUND", "No receipt exists for this payment.", { rule: "BH_PAYMENT_NOT_CONFIRMED" });
  }
  const allocations = await tx<{ invoiceId: string; invoiceNumber: string | null; amountMinor: number }[]>`
    select a.invoice_id, i.number as invoice_number, a.amount_minor
    from public.payment_allocations a left join public.invoices i on i.id = a.invoice_id
    where a.payment_id = ${paymentId} order by a.created_at`;
  const allocated = allocations.reduce((s, a) => s + a.amountMinor, 0);
  return {
    receiptNumber: p.receiptNumber,
    status: p.status,
    paymentId: p.id,
    organizationId: p.organizationId,
    childId: p.childId,
    paidOn: p.paidOn,
    confirmedAt: p.confirmedAt,
    method: p.methodKind,
    currency: p.currency,
    amountMinor: p.amountMinor,
    allocations,
    unallocatedMinor: p.amountMinor - allocated,
    voidedAt: p.voidedAt,
    voidReason: p.voidReason,
    notice: "Payment recorded and confirmed by the kindergarten. Presora does not collect or hold funds.",
  };
}
