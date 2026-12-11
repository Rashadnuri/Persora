import Link from "next/link";
import { PageHeader } from "@/components/patterns/page-header";
import { Money, Panel, Stat, Status, Table, Td, fmtDate, fmtDateTime } from "@/components/app/kit";
import { db } from "@/server/auth/viewer";
import { classroomsWith, orgCapabilities } from "@/server/queries/org";
import { orgAccess } from "@/server/auth/org-access";

export const metadata = { title: "Ümumi baxış" };

type Stats = {
  today: string; children_active?: number; capacity?: number; enrolled?: number; attendance_today?: Record<string, number>;
  attendance_rate_30d?: number | null; outstanding_minor?: number; overdue_minor?: number; collected_30d_minor?: number;
  pending_confirmation?: number; inquiries_open?: number;
};

export default async function OrgHome({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  await orgAccess(org);
  const base = `/app/${org}`;
  const d = await db(async (tx) => {
    const [row] = await tx<{ s: Stats }[]>`select public.org_dashboard_stats(${org}) as s`;
    const s = row!.s;
    const caps = await orgCapabilities(tx, org);
    const rooms = await classroomsWith(tx, org, "attendance.read");
    const inquiries = caps.has("enrollment.read") ? await tx<{ id: string; contactName: string; kind: string; status: string; createdAt: Date }[]>`
      select id, contact_name, kind, status::text, created_at from public.inquiries
      where organization_id = ${org} and status not in ('enrolled','closed_lost') order by created_at desc limit 5` : [];
    const pending = caps.has("finance.payment.confirm") ? await tx<{ id: string; amountMinor: number; paidOn: string; childName: string | null }[]>`
      select p.id, p.amount_minor, p.paid_on::text, c.first_name || ' ' || c.last_name as child_name
      from public.payments p left join public.children c on c.id = p.child_id
      where p.organization_id = ${org} and p.status = 'pending_confirmation' order by p.created_at limit 5` : [];
    return { s, caps, rooms, inquiries, pending };
  });
  const { s } = d;
  const att: Record<string, number> = s.attendance_today ?? {};
  const present = (att.present ?? 0) + (att.late ?? 0);
  const recorded = Object.values(att).reduce((a, b) => a + b, 0);
  return (
    <div className="space-y-6">
      <PageHeader title="Ümumi baxış" description={`Bu gün: ${fmtDate(s.today)}. Göstəricilər bazadakı canlı qeydlərdən hesablanır.`} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {s.children_active !== undefined && <Stat label="Aktiv uşaqlar" value={s.children_active} hint={`Yerlər: ${s.enrolled ?? 0} / ${s.capacity ?? 0}`} />}
        {s.attendance_today !== undefined && <Stat label="Bu gün gələnlər" value={present} hint={`${recorded} qeyd · 30 gün: ${s.attendance_rate_30d ?? "—"}%`} />}
        {s.outstanding_minor !== undefined && <Stat label="Ödənilməmiş qalıq" value={<Money minor={s.outstanding_minor} />} hint={<>Gecikmiş: <Money minor={s.overdue_minor} /></>} tone={s.overdue_minor ? "warning" : "default"} />}
        {s.collected_30d_minor !== undefined && <Stat label="Son 30 gündə daxilolma" value={<Money minor={s.collected_30d_minor} />} hint={`${s.pending_confirmation ?? 0} ödəniş təsdiq gözləyir`} />}
        {s.inquiries_open !== undefined && <Stat label="Açıq müraciətlər" value={s.inquiries_open} />}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {d.rooms.length > 0 && (
          <Panel title="Qruplarım" description="Davamiyyət və gündəlik hesabat üçün qrup seçin.">
            <ul className="divide-y">
              {d.rooms.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                  <span><span className="font-medium">{r.name}</span> <span className="text-charcoal-500">· {r.branchName}</span></span>
                  <span className="flex gap-3">
                    <Link className="inline-flex min-h-6 items-center font-medium text-forest-700 hover:underline" href={`${base}/davamiyyet?qrup=${r.id}`}>Davamiyyət</Link>
                    {d.caps.has("daily_report.read") && <Link className="inline-flex min-h-6 items-center font-medium text-forest-700 hover:underline" href={`${base}/gundelik?qrup=${r.id}`}>Hesabatlar</Link>}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        {d.caps.has("enrollment.read") && (
          <Panel title="Son müraciətlər" actions={<Link className="inline-flex min-h-6 items-center text-sm font-medium text-forest-700 hover:underline" href={`${base}/muracietler`}>Hamısı</Link>}>
            <Table head={["Ad", "Növ", "Status", "Tarix"]} empty="Açıq müraciət yoxdur.">
              {d.inquiries.map((i) => (
                <tr key={i.id}><Td className="font-medium">{i.contactName}</Td><Td>{KIND[i.kind] ?? i.kind}</Td><Td><Status value={i.status} /></Td><Td>{fmtDateTime(i.createdAt)}</Td></tr>
              ))}
            </Table>
          </Panel>
        )}
        {d.caps.has("finance.payment.confirm") && (
          <Panel title="Təsdiq gözləyən ödənişlər" description="Valideynlərin bildirdiyi ödənişlər yalnız təsdiqdən sonra balansa təsir edir."
            actions={<Link className="inline-flex min-h-6 items-center text-sm font-medium text-forest-700 hover:underline" href={`${base}/maliyye?tab=odenisler`}>Maliyyə</Link>}>
            <Table head={["Uşaq", "Məbləğ", "Tarix"]} empty="Gözləyən ödəniş yoxdur.">
              {d.pending.map((p) => <tr key={p.id}><Td>{p.childName ?? "—"}</Td><Td><Money minor={p.amountMinor} /></Td><Td>{fmtDate(p.paidOn)}</Td></tr>)}
            </Table>
          </Panel>
        )}
      </div>
    </div>
  );
}

const KIND: Record<string, string> = { inquiry: "Sual", visit: "Ziyarət", application: "Qeydiyyat" };
