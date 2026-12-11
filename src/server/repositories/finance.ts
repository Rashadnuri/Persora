import "server-only";
import type { Tx } from "../db/client";
import { likePattern, offsetOf, type Sort } from "../http/pagination";

/**
 * Finance data access. Every mutation is a SECURITY DEFINER function (migrations 1100/1500) that
 * checks permissions, keeps amounts in integer minor units, writes an audit entry and never
 * rewrites history (void/reject instead of update/delete). Client writes to finance tables are
 * revoked, so this module cannot bypass those rules even by mistake.
 */

export interface InvoiceRow {
  id: string;
  organizationId: string;
  branchId: string;
  childId: string;
  childName: string | null;
  number: string | null;
  status: string;
  displayStatus: string;
  periodStart: string | null;
  periodEnd: string | null;
  issueDate: string | null;
  dueDate: string | null;
  currency: string;
  subtotalMinor: number;
  discountMinor: number;
  totalMinor: number;
  paidMinor: number;
  balanceMinor: number | null;
  createdAt: Date;
}

export type InvoiceSortKey = "due_date" | "issue_date" | "total_minor" | "balance_minor" | "number" | "created_at";

const invoiceColumns = (tx: Tx) => tx`
  i.id, i.organization_id, i.branch_id, i.child_id, c.first_name || ' ' || c.last_name as child_name,
  i.number, i.status::text, s.display_status, i.period_start::text, i.period_end::text, i.issue_date::text,
  i.due_date::text, i.currency::text, i.subtotal_minor, i.discount_minor, i.total_minor, i.paid_minor,
  i.balance_minor, i.created_at`;

export async function listInvoices(tx: Tx, orgId: string, f: {
  page: number; pageSize: number; q?: string; status?: string; childId?: string; branchId?: string;
  dueFrom?: string; dueTo?: string; sort: Sort<InvoiceSortKey>;
}) {
  const order = {
    due_date: tx`i.due_date`, issue_date: tx`i.issue_date`, total_minor: tx`i.total_minor`,
    balance_minor: tx`i.balance_minor`, number: tx`i.number`, created_at: tx`i.created_at`,
  }[f.sort.key];
  const dir = f.sort.dir === "desc" ? tx`desc nulls last` : tx`asc nulls last`;
  return tx<(InvoiceRow & { total: number })[]>`
    select ${invoiceColumns(tx)}, count(*) over () as total
    from public.invoices i
    join public.v_invoice_status s on s.id = i.id
    left join public.children c on c.id = i.child_id
    where i.organization_id = ${orgId}
      ${f.status ? tx`and s.display_status = ${f.status}` : tx``}
      ${f.childId ? tx`and i.child_id = ${f.childId}` : tx``}
      ${f.branchId ? tx`and i.branch_id = ${f.branchId}` : tx``}
      ${f.dueFrom ? tx`and i.due_date >= ${f.dueFrom}::date` : tx``}
      ${f.dueTo ? tx`and i.due_date <= ${f.dueTo}::date` : tx``}
      ${f.q ? tx`and (i.number ilike ${likePattern(f.q)}
                      or public.az_fold(c.first_name || ' ' || c.last_name) like public.az_fold(${likePattern(f.q)}))` : tx``}
    order by ${order} ${dir}, i.id
    limit ${f.pageSize} offset ${offsetOf(f.page, f.pageSize)}`;
}

export async function getInvoice(tx: Tx, invoiceId: string) {
  const [invoice] = await tx<InvoiceRow[]>`
    select ${invoiceColumns(tx)}
    from public.invoices i
    join public.v_invoice_status s on s.id = i.id
    left join public.children c on c.id = i.child_id
    where i.id = ${invoiceId}`;
  if (!invoice) return null;
  const lines = await tx<{ id: string; kind: string; description: string; quantity: string; unitAmountMinor: number;
                           amountMinor: number; sort: number }[]>`
    select id, kind::text, description, quantity::text, unit_amount_minor, amount_minor, sort
    from public.invoice_lines where invoice_id = ${invoiceId} order by sort, id`;
  const allocations = await tx<{ id: string; paymentId: string; amountMinor: number; paymentStatus: string;
                                 receiptNumber: string | null; paidOn: string; createdAt: Date }[]>`
    select a.id, a.payment_id, a.amount_minor, p.status::text as payment_status, p.receipt_number,
           p.paid_on::text, a.created_at
    from public.payment_allocations a join public.payments p on p.id = a.payment_id
    where a.invoice_id = ${invoiceId} order by a.created_at`;
  return { ...invoice, lines, allocations };
}

export async function createDraftInvoice(tx: Tx, input: { childId: string; periodStart?: string; periodEnd?: string; dueDate?: string; notes?: string }) {
  const [row] = await tx<{ id: string }[]>`
    select id from public.create_draft_invoice(${input.childId}, ${input.periodStart ?? null}, ${input.periodEnd ?? null},
                                               ${input.dueDate ?? null}, ${input.notes ?? null})`;
  return row!.id;
}

export async function addInvoiceLine(tx: Tx, invoiceId: string, l: {
  kind: string; description: string; quantity: string; unitAmountMinor: number; feePlanId?: string; discountId?: string;
}) {
  // quantity travels as a decimal string and is cast to numeric in SQL: no binary floating point
  const [row] = await tx<{ id: string; amountMinor: number }[]>`
    select id, amount_minor from public.add_invoice_line(${invoiceId}, ${l.kind}::public.invoice_line_kind, ${l.description},
                                                         ${l.quantity}::numeric, ${l.unitAmountMinor}::bigint,
                                                         ${l.feePlanId ?? null}, ${l.discountId ?? null})`;
  return row!;
}

export async function removeInvoiceLine(tx: Tx, lineId: string) {
  await tx`select public.remove_invoice_line(${lineId})`;
}

export async function issueInvoice(tx: Tx, invoiceId: string) {
  await tx`select 1 from public.issue_invoice(${invoiceId})`;
}

export async function discardDraft(tx: Tx, invoiceId: string) {
  await tx`select public.discard_draft_invoice(${invoiceId})`;
}

export async function voidInvoice(tx: Tx, invoiceId: string, reason: string) {
  await tx`select 1 from public.void_invoice(${invoiceId}, ${reason})`;
}

export async function generateMonthly(tx: Tx, orgId: string, period: string, branchId: string | undefined, issue: boolean) {
  const [row] = await tx<{ created: number; issued: number }[]>`
    select created, issued from public.generate_monthly_invoices(${orgId}, ${period}::date, ${branchId ?? null}, ${issue})`;
  return row!;
}

export async function applyLateFees(tx: Tx, orgId: string, asOf: string) {
  const [row] = await tx<{ n: number }[]>`select public.apply_late_fees(${orgId}, ${asOf}::date) as n`;
  return row!.n;
}

// ------------------------------------------------------------------------------------------ payments
export interface PaymentRow {
  id: string;
  organizationId: string;
  branchId: string;
  childId: string | null;
  payerGuardianId: string | null;
  amountMinor: number;
  currency: string;
  methodKind: string;
  paidOn: string;
  externalReference: string | null;
  status: string;
  reportedByGuardian: boolean;
  confirmedAt: Date | null;
  receiptNumber: string | null;
  rejectedReason: string | null;
  voidedAt: Date | null;
  voidReason: string | null;
  allocatedMinor: number;
  createdAt: Date;
}

export type PaymentSortKey = "created_at" | "paid_on" | "amount_minor";

const paymentColumns = (tx: Tx) => tx`
  p.id, p.organization_id, p.branch_id, p.child_id, p.payer_guardian_id, p.amount_minor, p.currency::text,
  p.method_kind::text, p.paid_on::text, p.external_reference, p.status::text, p.reported_by_guardian,
  p.confirmed_at, p.receipt_number, p.rejected_reason, p.voided_at, p.void_reason,
  coalesce((select sum(a.amount_minor) from public.payment_allocations a where a.payment_id = p.id), 0)::bigint as allocated_minor,
  p.created_at`;

export async function listPayments(tx: Tx, orgId: string, f: {
  page: number; pageSize: number; q?: string; status?: string; childId?: string; branchId?: string; sort: Sort<PaymentSortKey>;
}) {
  const order = { created_at: tx`p.created_at`, paid_on: tx`p.paid_on`, amount_minor: tx`p.amount_minor` }[f.sort.key];
  const dir = f.sort.dir === "desc" ? tx`desc` : tx`asc`;
  return tx<(PaymentRow & { total: number })[]>`
    select ${paymentColumns(tx)}, count(*) over () as total
    from public.payments p
    where p.organization_id = ${orgId}
      ${f.status ? tx`and p.status = ${f.status}::public.payment_status` : tx``}
      ${f.childId ? tx`and p.child_id = ${f.childId}` : tx``}
      ${f.branchId ? tx`and p.branch_id = ${f.branchId}` : tx``}
      ${f.q ? tx`and (p.receipt_number ilike ${likePattern(f.q)} or p.external_reference ilike ${likePattern(f.q)})` : tx``}
    order by ${order} ${dir}, p.id
    limit ${f.pageSize} offset ${offsetOf(f.page, f.pageSize)}`;
}

export async function getPayment(tx: Tx, paymentId: string) {
  const [row] = await tx<PaymentRow[]>`select ${paymentColumns(tx)} from public.payments p where p.id = ${paymentId}`;
  return row ?? null;
}

export async function recordPayment(tx: Tx, orgId: string, input: {
  branchId: string; childId?: string; payerGuardianId?: string; methodId: string; amountMinor: number; paidOn: string;
  reference?: string; allocations: { invoiceId: string; amountMinor: number }[]; requestKey?: string;
}) {
  // tx.json(): sent as a jsonb array (a JS string bound to ::jsonb would be double-encoded as a JSON string)
  const allocations = tx.json(input.allocations.map((a) => ({ invoice_id: a.invoiceId, amount_minor: a.amountMinor })));
  const [row] = await tx<{ id: string }[]>`
    select id from public.record_payment(${orgId}, ${input.branchId}, ${input.childId ?? null}, ${input.payerGuardianId ?? null},
                                         ${input.methodId}, ${input.amountMinor}::bigint, ${input.paidOn}::date,
                                         ${input.reference ?? null}, ${allocations}, ${input.requestKey ?? null}::uuid)`;
  return row!.id;
}

export async function reportPayment(tx: Tx, input: {
  childId: string; methodId: string; amountMinor: number; paidOn: string; reference?: string; invoiceId?: string; requestKey?: string;
}) {
  const [row] = await tx<{ id: string }[]>`
    select id from public.report_payment(${input.childId}, ${input.methodId}, ${input.amountMinor}::bigint, ${input.paidOn}::date,
                                         ${input.reference ?? null}, ${input.invoiceId ?? null}, ${input.requestKey ?? null}::uuid)`;
  return row!.id;
}

export async function confirmPayment(tx: Tx, paymentId: string) {
  await tx`select 1 from public.confirm_payment(${paymentId})`;
}

export async function rejectPayment(tx: Tx, paymentId: string, reason: string) {
  await tx`select 1 from public.reject_payment(${paymentId}, ${reason})`;
}

export async function voidPayment(tx: Tx, paymentId: string, reason: string) {
  await tx`select 1 from public.void_payment(${paymentId}, ${reason})`;
}

export async function applyCredit(tx: Tx, paymentId: string, invoiceId: string, amountMinor: number) {
  const [row] = await tx<{ id: string }[]>`
    select id from public.apply_payment_credit(${paymentId}, ${invoiceId}, ${amountMinor}::bigint)`;
  return row!.id;
}

export async function listCredits(tx: Tx, orgId: string, childId?: string) {
  return tx<{ paymentId: string; childId: string | null; currency: string; amountMinor: number; allocatedMinor: number;
              unallocatedMinor: number }[]>`
    select payment_id, child_id, currency::text, amount_minor, allocated_minor, unallocated_minor
    from public.v_payment_credits
    where organization_id = ${orgId} and unallocated_minor > 0
      ${childId ? tx`and child_id = ${childId}` : tx``}
    order by payment_id`;
}

// ------------------------------------------------------------------------------------------ balances
export type BalanceSortKey = "outstanding_minor" | "overdue_minor" | "credit_minor";

export async function listBalances(tx: Tx, orgId: string, f: {
  page: number; pageSize: number; q?: string; branchId?: string; onlyOverdue?: boolean; sort: Sort<BalanceSortKey>;
}) {
  const order = { outstanding_minor: tx`b.outstanding_minor`, overdue_minor: tx`b.overdue_minor`, credit_minor: tx`b.credit_minor` }[f.sort.key];
  const dir = f.sort.dir === "desc" ? tx`desc` : tx`asc`;
  return tx<{ childId: string; childName: string | null; branchId: string; currency: string; outstandingMinor: number;
              overdueMinor: number; creditMinor: number; pendingConfirmationMinor: number; total: number }[]>`
    select b.child_id, c.first_name || ' ' || c.last_name as child_name, b.branch_id, b.currency::text,
           b.outstanding_minor, b.overdue_minor, b.credit_minor, b.pending_confirmation_minor, count(*) over () as total
    from public.v_child_balances b
    left join public.children c on c.id = b.child_id
    where b.organization_id = ${orgId}
      ${f.branchId ? tx`and b.branch_id = ${f.branchId}` : tx``}
      ${f.onlyOverdue ? tx`and b.overdue_minor > 0` : tx``}
      ${f.q ? tx`and public.az_fold(c.first_name || ' ' || c.last_name) like public.az_fold(${likePattern(f.q)})` : tx``}
    order by ${order} ${dir}, b.child_id
    limit ${f.pageSize} offset ${offsetOf(f.page, f.pageSize)}`;
}

export async function childBalance(tx: Tx, childId: string) {
  const [row] = await tx<{ childId: string; organizationId: string; currency: string; outstandingMinor: number;
                           overdueMinor: number; creditMinor: number; pendingConfirmationMinor: number }[]>`
    select child_id, organization_id, currency::text, outstanding_minor, overdue_minor, credit_minor, pending_confirmation_minor
    from public.v_child_balances where child_id = ${childId}`;
  return row ?? null;
}

export async function reconciliation(tx: Tx, orgId: string) {
  return tx<{ checkName: string; entityType: string; entityId: string; expectedMinor: number | null; actualMinor: number | null }[]>`
    select check_name, entity_type, entity_id, expected_minor, actual_minor from public.finance_reconciliation(${orgId})`;
}
