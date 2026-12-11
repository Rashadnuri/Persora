import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/patterns/page-header";
import { Empty, Panel, fmtDateTime } from "@/components/app/kit";
import { db, requireViewer } from "@/server/auth/viewer";
import { myAnnouncements } from "@/server/queries/portal";

export const metadata = { title: "Elanlar" };

export default async function AnnouncementsPage() {
  await requireViewer("/valideyn/elanlar");
  const rows = await db((tx) => myAnnouncements(tx));
  return (
    <div className="space-y-6">
      <PageHeader title="Elanlar" description="Uşağınızın bağçası, filialı və qrupu üçün dərc olunmuş elanlar." />
      {rows.length === 0 ? <Empty>Elan yoxdur.</Empty> : rows.map((a) => (
        <Panel key={a.id} title={<span className="flex items-center gap-2">{a.title}{a.isUrgent && <Badge variant="danger">Təcili</Badge>}</span>} description={`${a.organizationName ?? ""} · ${fmtDateTime(a.publishedAt)}`}>
          <p className="text-sm whitespace-pre-line text-charcoal-800">{a.body}</p>
        </Panel>
      ))}
    </div>
  );
}
