import { Badge } from "@/components/ui/badge";
import { Empty, Panel, fmtDate } from "@/components/app/kit";
import { tr } from "@/server/queries/marketplace";
import { db, requireViewer } from "@/server/auth/viewer";
import { observations } from "@/server/queries/portal";

export const metadata = { title: "İnkişaf" };

export default async function DevelopmentPage({ params }: { params: Promise<{ child: string }> }) {
  const { child } = await params;
  await requireViewer(`/valideyn/usaq/${child}/inkisaf`);
  const rows = await db((tx) => observations(tx, child));
  if (rows.length === 0) return <Empty>Müəllimlər hələ valideynlərə açıq inkişaf qeydi əlavə etməyib.</Empty>;
  return (
    <Panel title="İnkişaf müşahidələri" description="Yalnız müəllimin valideynlərlə paylaşdığı qeydlər.">
      <ul className="divide-y">
        {rows.map((o) => (
          <li key={o.id} className="py-3">
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-charcoal-500">
              <span>{fmtDate(o.observedOn)}</span>
              {o.domain ? <Badge variant="sage">{tr(o.domain as Record<string, string>)}</Badge> : null}
              {o.level && <Badge variant="outline">{o.level}</Badge>}
            </div>
            <p className="mt-1 text-sm whitespace-pre-line text-charcoal-800">{o.body}</p>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
