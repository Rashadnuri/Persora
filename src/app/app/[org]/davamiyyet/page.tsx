import { PageHeader } from "@/components/patterns/page-header";
import { ActionButton, ActionForm, NativeSelect, SubmitButton } from "@/components/app/action-form";
import { Empty, Panel, Status, Table, Td, bakuToday, fmtDate, fmtTime } from "@/components/app/kit";
import { RoomPicker } from "@/components/app/room-picker";
import { Input } from "@/components/ui/input";
import { checkOutAction, saveAttendanceAction } from "@/server/actions/org";
import { db } from "@/server/auth/viewer";
import { roster } from "@/server/repositories/attendance";
import { classroomsWith } from "@/server/queries/org";
import { requireOrgCap } from "@/server/auth/org-access";

export const metadata = { title: "Davamiyyət" };
const STATUSES: [string, string][] = [["present", "Gəlib"], ["late", "Gecikib"], ["absent", "Gəlməyib"], ["excused", "Üzrlü"], ["sick", "Xəstə"]];

export default async function AttendancePage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ qrup?: string; tarix?: string }> }) {
  const { org } = await params;
  await requireOrgCap(org, "attendance.read");
  const sp = await searchParams;
  const today = bakuToday();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.tarix ?? "") && sp.tarix! <= today ? sp.tarix! : today;
  const d = await db(async (tx) => {
    const rooms = await classroomsWith(tx, org, "attendance.read");
    const writable = new Set((await classroomsWith(tx, org, "attendance.write")).map((r) => r.id));
    const room = rooms.find((r) => r.id === sp.qrup) ?? rooms[0];
    return { rooms, room, canWrite: room ? writable.has(room.id) : false, rows: room ? await roster(tx, room.id, date) : [] };
  });
  if (!d.room) return (<div className="space-y-6"><PageHeader title="Davamiyyət" /><Empty>Davamiyyət apara biləcəyiniz qrup yoxdur. Qrupa təyin olunmaq üçün administratora müraciət edin.</Empty></div>);
  const formId = "attendance-form";
  return (
    <div className="space-y-6">
      <PageHeader title="Davamiyyət" description={`${d.room.name} · ${fmtDate(date)}. "Gəlib" və ya "Gecikib" seçildikdə giriş vaxtı qeyd olunur və valideynlərə bildiriş göndərilir.`} />
      <RoomPicker rooms={d.rooms} room={d.room.id} date={date} />
      <Panel>
        {d.rows.length === 0 ? <Empty>Bu tarixdə qrupda qeydiyyatlı uşaq yoxdur.</Empty> : (
          <>
            <Table head={["Uşaq", "Status", "Qeyd", "Giriş", "Çıxış"]}>
              {d.rows.map((r) => (
                <tr key={r.childId}>
                  <Td className="font-medium">{r.firstName} {r.lastName}{r.status && <span className="ml-2"><Status value={r.status} /></span>}</Td>
                  <Td>
                    {d.canWrite ? (
                      <NativeSelect form={formId} name={`status:${r.childId}`} defaultValue={r.status ?? ""} aria-label={`${r.firstName} status`} className="min-w-32">
                        <option value="">—</option>{STATUSES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </NativeSelect>
                    ) : <Status value={r.status} />}
                  </Td>
                  <Td>{d.canWrite ? <Input form={formId} name={`note:${r.childId}`} defaultValue={r.note ?? ""} maxLength={300} aria-label={`${r.firstName} qeyd`} className="min-w-40" /> : r.note}</Td>
                  <Td>{fmtTime(r.checkInAt)}</Td>
                  <Td>
                    {r.checkOutAt ? fmtTime(r.checkOutAt) : d.canWrite && r.recordId && r.checkInAt ? (
                      <ActionButton action={checkOutAction} fields={{ org, recordId: r.recordId }}>Çıxış</ActionButton>
                    ) : "—"}
                  </Td>
                </tr>
              ))}
            </Table>
            {d.canWrite && (
              <ActionForm action={saveAttendanceAction} id={formId} resetOnSuccess={false} className="mt-4">
                <input type="hidden" name="org" value={org} /><input type="hidden" name="classroomId" value={d.room.id} /><input type="hidden" name="date" value={date} />
                <SubmitButton pendingLabel="Saxlanılır…">Davamiyyəti saxla</SubmitButton>
              </ActionForm>
            )}
          </>
        )}
      </Panel>
    </div>
  );
}
