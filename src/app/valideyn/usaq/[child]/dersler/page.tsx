import { Empty, Panel, Status, Table, Td, fmtDate } from "@/components/app/kit";
import { tr } from "@/server/queries/marketplace";
import { db, requireViewer } from "@/server/auth/viewer";
import { lessons, menus, myChild } from "@/server/queries/portal";

export const metadata = { title: "Dərslər və menyu" };
const MEAL: Record<string, string> = { breakfast: "Səhər yeməyi", lunch: "Nahar", snack: "Ara yemək", dinner: "Şam yeməyi" };

export default async function LessonsPage({ params }: { params: Promise<{ child: string }> }) {
  const { child } = await params;
  const actor = await requireViewer(`/valideyn/usaq/${child}/dersler`);
  const data = await db(async (tx) => {
    const c = await myChild(tx, actor.userId, child);
    return { l: await lessons(tx, child), m: c ? await menus(tx, c.branchId) : [] };
  });
  return (
    <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
      <Panel title="Dərslər" description="Keçən həftə və növbəti iki həftə.">
        <Table head={["Tarix", "Vaxt", "Fənn", "Mövzu", "Status"]} empty="Bu dövr üçün dərs planlaşdırılmayıb.">
          {data.l.map((r) => (
            <tr key={r.id}>
              <Td className="whitespace-nowrap">{fmtDate(r.date)}</Td>
              <Td className="tabular whitespace-nowrap">{r.startsAt.slice(0, 5)}–{r.endsAt.slice(0, 5)}</Td>
              <Td>{tr(r.subject as Record<string, string>, "—")}</Td>
              <Td className="text-charcoal-600">{r.topic ?? ""}</Td>
              <Td><Status value={r.status === "planned" ? "pending" : r.status === "held" ? "completed" : "cancelled"} /></Td>
            </tr>
          ))}
        </Table>
      </Panel>
      <Panel title="Menyu" description="Filialın bu həftəki menyusu.">
        {data.m.length === 0 ? <Empty>Menyu əlavə edilməyib.</Empty> : (
          <ul className="divide-y">
            {data.m.map((x) => (
              <li key={x.id} className="py-2.5 text-sm">
                <p className="text-[12px] text-charcoal-500">{fmtDate(x.date)} · {MEAL[x.mealType] ?? x.mealType}</p>
                <p className="text-charcoal-800">{Array.isArray(x.items) ? (x.items as unknown[]).map(String).join(", ") : ""}</p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
