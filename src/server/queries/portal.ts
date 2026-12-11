import "server-only";
import type { Tx } from "../db/client";

/**
 * Family portal reads. Every query runs as the signed-in guardian under RLS: children, records and
 * invoices are visible only through an active child_guardians link and its capabilities
 * (reports / finance / message). Another family's data is never reachable from here.
 */

export interface PortalChild {
  id: string; firstName: string; lastName: string; birthDate: string; status: string;
  organizationId: string; organizationName: string | null; isDemo: boolean | null;
  classroomName: string | null; branchId: string;
  canViewReports: boolean; canViewFinance: boolean; canMessage: boolean; relationship: string | null;
}

export async function myChildren(tx: Tx, userId: string) {
  return tx<PortalChild[]>`
    select c.id, c.first_name, c.last_name, c.birth_date::text, c.status::text, c.organization_id, c.branch_id,
           o.display_name as organization_name, o.is_demo,
           (select cl.name from public.enrollments e join public.classrooms cl on cl.id = e.classroom_id
             where e.child_id = c.id and e.status in ('active','paused') order by e.starts_on desc limit 1) as classroom_name,
           cg.can_view_reports, cg.can_view_finance, cg.can_message, cg.relationship
    from public.guardians g
    join public.child_guardians cg on cg.guardian_id = g.id and cg.is_active
    join public.children c on c.id = cg.child_id
    left join public.organizations o on o.id = c.organization_id
    where g.user_id = ${userId}
    order by c.first_name, c.last_name`;
}

export async function myChild(tx: Tx, userId: string, childId: string) {
  const rows = await myChildren(tx, userId);
  return rows.find((c) => c.id === childId) ?? null;
}

export async function attendanceHistory(tx: Tx, childId: string, days = 60) {
  return tx<{ id: string; date: string; status: string; checkInAt: Date | null; checkOutAt: Date | null; note: string | null; classroomName: string | null }[]>`
    select a.id, a.date::text, a.status::text, a.check_in_at, a.check_out_at, a.note, cl.name as classroom_name
    from public.attendance_records a left join public.classrooms cl on cl.id = a.classroom_id
    where a.child_id = ${childId} and a.date > current_date - ${days}::int
    order by a.date desc`;
}

export async function dailyReports(tx: Tx, childId: string) {
  return tx<{ id: string; date: string; mood: string | null; summary: string | null; entries: unknown; publishedAt: Date | null }[]>`
    select id, date::text, mood, summary, entries, published_at from public.daily_reports
    where child_id = ${childId} and status = 'published' order by date desc limit 60`;
}

export async function observations(tx: Tx, childId: string) {
  return tx<{ id: string; kind: string; level: string | null; body: string; observedOn: string; domain: unknown }[]>`
    select o.id, o.kind, o.level, o.body, o.observed_on::text, d.name as domain
    from public.development_observations o left join public.development_domains d on d.id = o.domain_id
    where o.child_id = ${childId} order by o.observed_on desc limit 100`;
}

export async function childFinance(tx: Tx, childId: string) {
  const invoices = await tx<{ id: string; number: string | null; status: string; displayStatus: string | null; periodStart: string | null; periodEnd: string | null;
    issueDate: string | null; dueDate: string | null; currency: string; totalMinor: number; paidMinor: number; balanceMinor: number }[]>`
    select i.id, i.number, i.status::text, v.display_status as display_status, i.period_start::text, i.period_end::text,
           i.issue_date::text, i.due_date::text, i.currency, i.total_minor, i.paid_minor, i.balance_minor
    from public.invoices i left join public.v_invoice_status v on v.id = i.id
    where i.child_id = ${childId} and i.status <> 'draft' order by i.issue_date desc nulls last limit 100`;
  const payments = await tx<{ id: string; amountMinor: number; currency: string; paidOn: string; status: string; receiptNumber: string | null; methodKind: string | null; rejectedReason: string | null }[]>`
    select id, amount_minor, currency, paid_on::text, status::text, receipt_number, method_kind::text, rejected_reason
    from public.payments where child_id = ${childId} order by paid_on desc, created_at desc limit 100`;
  const [balance] = await tx<{ outstandingMinor: number; overdueMinor: number; creditMinor: number; pendingConfirmationMinor: number; currency: string }[]>`
    select outstanding_minor, overdue_minor, credit_minor, pending_confirmation_minor, currency from public.v_child_balances where child_id = ${childId}`;
  const methods = await tx<{ id: string; kind: string; label: unknown; instructions: unknown }[]>`
    select pm.id, pm.kind::text, pm.label, pm.instructions from public.payment_methods pm
    join public.children c on c.organization_id = pm.organization_id where c.id = ${childId} and pm.is_active order by pm.kind`;
  return { invoices, payments, balance: balance ?? null, methods };
}

export async function lessons(tx: Tx, childId: string) {
  return tx<{ id: string; date: string; startsAt: string; endsAt: string; status: string; topic: string | null; subject: unknown; classroomName: string }[]>`
    select l.id, l.date::text, l.starts_at::text, l.ends_at::text, l.status::text, l.topic, s.name as subject, cl.name as classroom_name
    from public.lessons l
    join public.enrollments e on e.classroom_id = l.classroom_id and e.child_id = ${childId} and e.status in ('active','paused')
    join public.classrooms cl on cl.id = l.classroom_id
    left join public.subjects s on s.id = l.subject_id
    where l.date between current_date - 7 and current_date + 14 and l.deleted_at is null
    order by l.date, l.starts_at limit 200`;
}

export async function menus(tx: Tx, branchId: string) {
  return tx<{ id: string; date: string; mealType: string; items: unknown }[]>`
    select id, date::text, meal_type, items from public.menus
    where branch_id = ${branchId} and date between current_date - 1 and current_date + 7 order by date, meal_type`;
}

export async function myApplications(tx: Tx) {
  return tx<{ id: string; kind: string; status: string; childFirstName: string | null; childLastName: string | null; createdAt: Date; decisionNote: string | null; listingName: string | null; listingSlug: string | null }[]>`
    select i.id, i.kind, i.status::text, i.child_first_name, i.child_last_name, i.created_at, i.decision_note,
           l.name as listing_name, l.slug as listing_slug
    from public.inquiries i left join public.listings l on l.id = i.listing_id
    where i.parent_user_id = (select auth.uid()) order by i.created_at desc limit 100`;
}

export async function myAnnouncements(tx: Tx) {
  return tx<{ id: string; title: string; body: string; isUrgent: boolean; publishedAt: Date | null; organizationName: string | null }[]>`
    select a.id, a.title, a.body, a.is_urgent, a.published_at, o.display_name as organization_name
    from public.announcements a left join public.organizations o on o.id = a.organization_id
    where a.status = 'published' order by a.published_at desc nulls last limit 50`;
}
