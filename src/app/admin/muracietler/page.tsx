import { PageHeader } from "@/components/patterns/page-header";
import { ActionForm, NativeSelect, SubmitButton } from "@/components/app/action-form";
import { Panel, Status, Table, Td, fmtDateTime } from "@/components/app/kit";
import { setTicketStatusAction } from "@/server/actions/admin";
import { db, requirePlatformAdmin } from "@/server/auth/viewer";

export const metadata = { title: "Şikayət və müraciətlər" };
const CAT: Record<string, string> = { complaint: "Şikayət", technical: "Texniki", billing: "Ödəniş", account: "Hesab", safety: "Təhlükəsizlik", other: "Digər", contact: "Əlaqə forması", onboarding: "Qoşulma" };

function StatusForm({ kind, id, status }: { kind: "report" | "ticket"; id: string; status: string }) {
  return (
    <ActionForm action={setTicketStatusAction} hideMessage={false} className="flex items-center gap-2">
      <input type="hidden" name="kind" value={kind} /><input type="hidden" name="itemId" value={id} />
      <NativeSelect name="status" defaultValue={status} aria-label="Status" className="w-36"><option value="open">Açıq</option><option value="pending">Gözləyir</option><option value="resolved">Həll edilib</option><option value="closed">Bağlanıb</option></NativeSelect>
      <SubmitButton size="sm" variant="outline">Saxla</SubmitButton>
    </ActionForm>
  );
}

export default async function AdminTickets({ searchParams }: { searchParams: Promise<{ hamisi?: string }> }) {
  await requirePlatformAdmin();
  const all = (await searchParams).hamisi === "1";
  const d = await db(async (tx) => ({
    tickets: await tx<{ id: string; category: string; subject: string; body: string; status: string; contactName: string | null; contactEmail: string | null; opener: string | null; orgName: string | null; createdAt: Date }[]>`
      select t.id, t.category, t.subject, t.body, t.status::text, t.contact_name, t.contact_email::text, p.email::text as opener, o.display_name as org_name, t.created_at
      from public.support_tickets t left join public.profiles p on p.id = t.opened_by left join public.organizations o on o.id = t.organization_id
      where ${all ? tx`true` : tx`t.status in ('open','pending')`} order by t.created_at desc limit 200`,
    reports: await tx<{ id: string; targetType: string; targetId: string; reason: string; status: string; createdAt: Date }[]>`
      select id, target_type, target_id::text, reason, status::text, created_at from public.content_reports
      where ${all ? tx`true` : tx`status in ('open','pending')`} order by created_at desc limit 200`,
  }));
  return (
    <div className="space-y-6">
      <PageHeader title="Şikayət və müraciətlər" description="Əlaqə formasından gələn müraciətlər, dəstək sorğuları və məzmun şikayətləri."
        actions={<a className="inline-flex min-h-6 items-center text-sm font-medium text-forest-700 hover:underline" href={all ? "/admin/muracietler" : "/admin/muracietler?hamisi=1"}>{all ? "Yalnız açıqlar" : "Hamısı"}</a>} />
      <Panel title="Dəstək və əlaqə müraciətləri">
        <Table head={["Tarix", "Kateqoriya", "Kimdən", "Mövzu və mətn", "Status"]} empty="Müraciət yoxdur.">
          {d.tickets.map((t) => (
            <tr key={t.id}>
              <Td className="whitespace-nowrap">{fmtDateTime(t.createdAt)}</Td><Td>{CAT[t.category] ?? t.category}</Td>
              <Td>{t.contactName ?? t.opener ?? "—"}{t.contactEmail && <a className="block text-[12px] text-forest-700 hover:underline" href={`mailto:${t.contactEmail}`}>{t.contactEmail}</a>}{t.orgName && <span className="block text-[12px] text-charcoal-500">{t.orgName}</span>}</Td>
              <Td className="max-w-md"><span className="font-medium">{t.subject}</span><span className="block text-[13px] whitespace-pre-line text-charcoal-600">{t.body}</span></Td>
              <Td><Status value={t.status} /><StatusForm kind="ticket" id={t.id} status={t.status} /></Td>
            </tr>
          ))}
        </Table>
      </Panel>
      <Panel title="Məzmun şikayətləri">
        <Table head={["Tarix", "Obyekt", "Səbəb", "Status"]} empty="Şikayət yoxdur.">
          {d.reports.map((r) => (
            <tr key={r.id}><Td className="whitespace-nowrap">{fmtDateTime(r.createdAt)}</Td><Td>{r.targetType}<span className="block text-[12px] text-charcoal-500">{r.targetId}</span></Td>
              <Td className="max-w-md whitespace-pre-line">{r.reason}</Td><Td><Status value={r.status} /><StatusForm kind="report" id={r.id} status={r.status} /></Td></tr>
          ))}
        </Table>
      </Panel>
    </div>
  );
}
