import { Panel, Stat, Status, Table, Td, fmtDate, fmtTime } from "@/components/app/kit";
import { db, requireViewer } from "@/server/auth/viewer";
import { attendanceHistory } from "@/server/queries/portal";

export const metadata = { title: "Davamiyyət" };

export default async function AttendancePage({ params }: { params: Promise<{ child: string }> }) {
  const { child } = await params;
  await requireViewer(`/valideyn/usaq/${child}/davamiyyet`);
  const rows = await db((tx) => attendanceHistory(tx, child, 90));
  const count = (s: string) => rows.filter((r) => r.status === s).length;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Gəlib" value={count("present") + count("late")} hint="son 90 gün" tone="success" />
        <Stat label="Gecikib" value={count("late")} />
        <Stat label="Gəlməyib" value={count("absent")} tone={count("absent") ? "danger" : "default"} />
        <Stat label="Üzrlü / xəstə" value={count("excused") + count("sick")} />
      </div>
      <Panel title="Son 90 gün" description="Müəllimin qeyd etdiyi gəliş və gediş vaxtları.">
        <Table head={["Tarix", "Status", "Gəliş", "Gediş", "Qeyd"]} empty="Hələ davamiyyət qeydi yoxdur.">
          {rows.map((r) => (
            <tr key={r.id}>
              <Td className="font-medium whitespace-nowrap">{fmtDate(r.date)}</Td>
              <Td><Status value={r.status} /></Td>
              <Td className="tabular">{fmtTime(r.checkInAt)}</Td>
              <Td className="tabular">{fmtTime(r.checkOutAt)}</Td>
              <Td className="text-charcoal-600">{r.note ?? ""}</Td>
            </tr>
          ))}
        </Table>
      </Panel>
    </div>
  );
}
