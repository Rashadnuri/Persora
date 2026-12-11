import Link from "next/link";
import { PageHeader } from "@/components/patterns/page-header";
import { Panel, Stat, Status, fmtDateTime } from "@/components/app/kit";
import { db, requirePlatformAdmin } from "@/server/auth/viewer";

export const metadata = { title: "Ümumi baxış" };
type S = { organizations: Record<string, number>; organizations_demo: number; verification_pending: number; listings_published: number; users: number;
  children_active: number; enrollments_active: number; inquiries_30d: number; reviews_pending: number; reports_open: number; tickets_open: number; generated_at: string };

export default async function AdminHome() {
  await requirePlatformAdmin();
  const [row] = await db((tx) => tx<{ s: S }[]>`select public.admin_platform_stats() as s`);
  const s = row!.s;
  return (
    <div className="space-y-6">
      <PageHeader title="Ümumi baxış" description={`Canlı göstəricilər (demo təşkilatlar istisna). Hesablanıb: ${fmtDateTime(s.generated_at)}.`} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Yoxlama gözləyir" value={<Link className="hover:underline" href="/admin/yoxlama">{s.verification_pending}</Link>} tone={s.verification_pending ? "warning" : "default"} />
        <Stat label="Dərc olunmuş profillər" value={s.listings_published} />
        <Stat label="İstifadəçilər" value={s.users} />
        <Stat label="Aktiv uşaqlar" value={s.children_active} hint={`${s.enrollments_active} aktiv qeydiyyat`} />
        <Stat label="Son 30 gündə müraciət" value={s.inquiries_30d} />
        <Stat label="Moderasiya gözləyən rəylər" value={<Link className="hover:underline" href="/admin/reyler">{s.reviews_pending}</Link>} tone={s.reviews_pending ? "warning" : "default"} />
        <Stat label="Açıq şikayətlər" value={<Link className="hover:underline" href="/admin/muracietler">{s.reports_open}</Link>} />
        <Stat label="Açıq dəstək müraciətləri" value={s.tickets_open} />
      </div>
      <Panel title="Təşkilatlar statusa görə" description={`Demo təşkilatlar: ${s.organizations_demo}`}>
        <ul className="flex flex-wrap gap-4 text-sm">
          {Object.entries(s.organizations).map(([k, v]) => <li key={k} className="flex items-center gap-2"><Status value={k} /> {v}</li>)}
          {Object.keys(s.organizations).length === 0 && <li className="text-charcoal-500">Təşkilat yoxdur.</li>}
        </ul>
      </Panel>
    </div>
  );
}
