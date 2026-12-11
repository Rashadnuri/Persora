import Link from "next/link";
import { ArrowRight, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/patterns/page-header";
import { Money, Panel, Status, fmtDate, fmtDateTime, fmtTime } from "@/components/app/kit";
import { notificationText } from "@/lib/notifications";
import { ageLabel } from "@/lib/format";
import { db, requireViewer } from "@/server/auth/viewer";
import { myApplications, myChildren } from "@/server/queries/portal";

export const metadata = { title: "Ümumi baxış" };

function monthsSince(birth: string) {
  const b = new Date(`${birth}T00:00:00Z`);
  const n = new Date();
  return Math.max(0, (n.getUTCFullYear() - b.getUTCFullYear()) * 12 + n.getUTCMonth() - b.getUTCMonth() - (n.getUTCDate() < b.getUTCDate() ? 1 : 0));
}

export default async function FamilyHome() {
  const actor = await requireViewer("/valideyn");
  const data = await db(async (tx) => {
    const children = await myChildren(tx, actor.userId);
    // one query per kind for all children (not one per child)
    const ids = children.map((c) => c.id);
    const finIds = children.filter((c) => c.canViewFinance).map((c) => c.id);
    const [atts, reps, bals] = ids.length === 0 ? [[], [], []] : await Promise.all([
      tx<{ childId: string; date: string; status: string; checkInAt: Date | null; checkOutAt: Date | null }[]>`
        select distinct on (child_id) child_id, date::text, status::text, check_in_at, check_out_at
        from public.attendance_records where child_id = any(${ids}::uuid[]) order by child_id, date desc`,
      tx<{ childId: string; date: string }[]>`
        select distinct on (child_id) child_id, date::text from public.daily_reports
        where child_id = any(${ids}::uuid[]) and status = 'published' order by child_id, date desc`,
      finIds.length === 0 ? Promise.resolve([] as { childId: string; outstandingMinor: number; overdueMinor: number }[]) :
        tx<{ childId: string; outstandingMinor: number; overdueMinor: number }[]>`
          select child_id, outstanding_minor, overdue_minor from public.v_child_balances where child_id = any(${finIds}::uuid[])`,
    ]);
    const by = <T extends { childId: string }>(rows: readonly T[]) => new Map(rows.map((r) => [r.childId, r]));
    const att = by(atts), rep = by(reps), bal = by(bals);
    const summary = children.map((c) => ({ c, att: att.get(c.id) ?? null, rep: rep.get(c.id) ?? null, bal: c.canViewFinance ? bal.get(c.id) ?? null : null }));
    const notifications = await tx<{ id: string; titleKey: string; params: unknown; link: string | null; readAt: Date | null; createdAt: Date }[]>`
      select id, title_key, params, link, read_at, created_at from public.notifications order by created_at desc limit 6`;
    const apps = (await myApplications(tx)).filter((a) => !["enrolled", "closed_lost"].includes(a.status));
    return { summary, notifications, apps };
  });

  return (
    <div className="space-y-8">
      <PageHeader title="Ümumi baxış" description="Uşaqlarınız, müraciətləriniz və son bildirişlər." />
      {data.summary.length === 0 ? (
        <Panel>
          <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-semibold text-charcoal-900">Hələ bağlı uşaq yoxdur</p>
              <p className="text-sm text-charcoal-500">Bağça qeydiyyat müraciətinizi təsdiqlədikdə və ya sizi valideyn kimi dəvət etdikdə uşağınız burada görünəcək.</p>
            </div>
            <Button asChild><Link href="/bagcalar"><Search /> Bağça axtar</Link></Button>
          </div>
        </Panel>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {data.summary.map(({ c, att, rep, bal }) => (
            <Panel key={c.id} title={<span className="flex items-center gap-2">{c.firstName} {c.lastName}{c.isDemo && <Badge variant="demo">Demo</Badge>}</span>}
              description={[c.organizationName, c.classroomName, ageLabel(monthsSince(c.birthDate))].filter(Boolean).join(" · ")}
              actions={<Button asChild size="sm" variant="outline"><Link href={`/valideyn/usaq/${c.id}/davamiyyet`}>Aç <ArrowRight /></Link></Button>}>
              <dl className="grid gap-3 sm:grid-cols-3">
                <div>
                  <dt className="text-[12px] text-charcoal-500">Son davamiyyət</dt>
                  <dd className="mt-1 text-sm">{att ? <><Status value={att.status} /> <span className="block text-[12px] text-charcoal-500">{fmtDate(att.date)}{att.checkInAt ? ` · ${fmtTime(att.checkInAt)}` : ""}{att.checkOutAt ? `–${fmtTime(att.checkOutAt)}` : ""}</span></> : "—"}</dd>
                </div>
                <div>
                  <dt className="text-[12px] text-charcoal-500">Son hesabat</dt>
                  <dd className="mt-1 text-sm font-medium">{c.canViewReports ? (rep ? <Link className="hover:underline" href={`/valideyn/usaq/${c.id}/gundelik`}>{fmtDate(rep.date)}</Link> : "—") : "İcazə yoxdur"}</dd>
                </div>
                <div>
                  <dt className="text-[12px] text-charcoal-500">Qalıq borc</dt>
                  <dd className="mt-1 text-sm font-medium">{c.canViewFinance ? (bal ? <Link className="hover:underline" href={`/valideyn/usaq/${c.id}/maliyye`}><Money minor={bal.outstandingMinor} /></Link> : <Money minor={0} />) : "İcazə yoxdur"}</dd>
                </div>
              </dl>
            </Panel>
          ))}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Son bildirişlər" actions={<Button asChild size="sm" variant="ghost"><Link href="/valideyn/bildirisler">Hamısı</Link></Button>}>
          {data.notifications.length === 0 ? <p className="text-sm text-charcoal-500">Bildiriş yoxdur.</p> : (
            <ul className="divide-y">
              {data.notifications.map((n) => {
                const t = notificationText(n.titleKey, n.params);
                const inner = <><span className={n.readAt ? "text-charcoal-700" : "font-semibold text-charcoal-900"}>{t.title}</span>{t.body && <span className="block text-[13px] text-charcoal-500">{t.body}</span>}<span className="block text-[12px] text-charcoal-500">{fmtDateTime(n.createdAt)}</span></>;
                return <li key={n.id} className="py-2.5 text-sm">{n.link ? <Link href={n.link} className="block hover:underline">{inner}</Link> : inner}</li>;
              })}
            </ul>
          )}
        </Panel>
        <Panel title="Açıq müraciətlər" actions={<Button asChild size="sm" variant="ghost"><Link href="/valideyn/muracietler">Hamısı</Link></Button>}>
          {data.apps.length === 0 ? <p className="text-sm text-charcoal-500">Açıq müraciət yoxdur.</p> : (
            <ul className="divide-y">
              {data.apps.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="min-w-0"><span className="block truncate font-medium">{a.listingName ?? "Bağça"}</span><span className="text-[12px] text-charcoal-500">{fmtDate(a.createdAt)}</span></span>
                  <Status value={a.status} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
