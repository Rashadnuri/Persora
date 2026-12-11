import { Empty, Panel, fmtDate, fmtDateTime } from "@/components/app/kit";
import { db, requireViewer } from "@/server/auth/viewer";
import { dailyReports, myChild } from "@/server/queries/portal";

export const metadata = { title: "Gündəlik hesabat" };

const MOOD: Record<string, string> = { great: "Əla", good: "Yaxşı", ok: "Normal", tired: "Yorğun", upset: "Narahat" };

function entriesList(v: unknown): { label: string; value: string }[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((e) => (e && typeof e === "object" && "label" in e && "value" in e ? [{ label: String((e as { label: unknown }).label), value: String((e as { value: unknown }).value) }] : []));
}

export default async function DailyPage({ params }: { params: Promise<{ child: string }> }) {
  const { child } = await params;
  const actor = await requireViewer(`/valideyn/usaq/${child}/gundelik`);
  const { c, rows } = await db(async (tx) => ({ c: await myChild(tx, actor.userId, child), rows: await dailyReports(tx, child) }));
  if (c && !c.canViewReports) return <Empty>Bu uşağın hesabatlarına baxmaq üçün bağça sizə icazə verməyib.</Empty>;
  if (rows.length === 0) return <Empty>Hələ dərc olunmuş gündəlik hesabat yoxdur.</Empty>;
  return (
    <div className="space-y-4">
      {rows.map((r) => (
        <Panel key={r.id} title={fmtDate(r.date)} description={`Dərc olunub: ${fmtDateTime(r.publishedAt)}${r.mood ? ` · Əhval: ${MOOD[r.mood] ?? r.mood}` : ""}`}>
          {r.summary && <p className="text-sm whitespace-pre-line text-charcoal-800">{r.summary}</p>}
          {entriesList(r.entries).length > 0 && (
            <dl className="mt-3 grid gap-2 sm:grid-cols-2">
              {entriesList(r.entries).map((e, i) => <div key={i}><dt className="text-[12px] text-charcoal-500">{e.label}</dt><dd className="text-sm">{e.value}</dd></div>)}
            </dl>
          )}
        </Panel>
      ))}
    </div>
  );
}
