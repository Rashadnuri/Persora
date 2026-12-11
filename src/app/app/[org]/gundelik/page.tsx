import { PageHeader } from "@/components/patterns/page-header";
import { ActionForm, CheckField, NativeSelect, SubmitButton } from "@/components/app/action-form";
import { FormField } from "@/components/app/form-field";
import { Empty, Panel, Status, bakuToday, fmtDate, fmtDateTime } from "@/components/app/kit";
import { RoomPicker } from "@/components/app/room-picker";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { saveDailyReportAction } from "@/server/actions/org";
import { db } from "@/server/auth/viewer";
import { roster } from "@/server/repositories/attendance";
import { classroomsWith } from "@/server/queries/org";
import { requireOrgCap } from "@/server/auth/org-access";

export const metadata = { title: "Gündəlik hesabatlar" };
const MOODS: [string, string][] = [["great", "Əla"], ["good", "Yaxşı"], ["okay", "Normal"], ["unsettled", "Narahat"], ["unwell", "Özünü pis hiss edir"]];
type Entry = { kind: string; text?: string };

export default async function DailyReportsPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ qrup?: string; tarix?: string }> }) {
  const { org } = await params;
  await requireOrgCap(org, "daily_report.read");
  const sp = await searchParams;
  const today = bakuToday();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.tarix ?? "") && sp.tarix! <= today ? sp.tarix! : today;
  const d = await db(async (tx) => {
    const rooms = await classroomsWith(tx, org, "daily_report.read");
    const writable = new Set((await classroomsWith(tx, org, "daily_report.write")).map((r) => r.id));
    const room = rooms.find((r) => r.id === sp.qrup) ?? rooms[0];
    if (!room) return { rooms, room, canWrite: false, kids: [], reports: new Map() };
    const kids = await roster(tx, room.id, date);
    const reps = await tx<{ childId: string; status: string; mood: string | null; summary: string | null; entries: Entry[]; publishedAt: Date | null }[]>`
      select child_id, status::text, mood, summary, entries, published_at from public.daily_reports where classroom_id = ${room.id} and date = ${date}::date`;
    return { rooms, room, canWrite: writable.has(room.id), kids, reports: new Map(reps.map((r) => [r.childId, r])) };
  });
  if (!d.room) return (<div className="space-y-6"><PageHeader title="Gündəlik hesabatlar" /><Empty>Hesabat yaza biləcəyiniz qrup yoxdur.</Empty></div>);
  return (
    <div className="space-y-6">
      <PageHeader title="Gündəlik hesabatlar" description={`${d.room.name} · ${fmtDate(date)}. Dərc olunan hesabat yalnız hesabatları görmə icazəsi olan valideynlərə çatır.`} />
      <RoomPicker rooms={d.rooms} room={d.room.id} date={date} />
      {d.kids.length === 0 && <Empty>Bu tarixdə qrupda qeydiyyatlı uşaq yoxdur.</Empty>}
      <div className="grid gap-4 lg:grid-cols-2">
        {d.kids.map((k) => {
          const r = d.reports.get(k.childId) as { status: string; mood: string | null; summary: string | null; entries: Entry[]; publishedAt: Date | null } | undefined;
          const e = (kind: string) => r?.entries?.find((x) => x.kind === kind)?.text ?? "";
          return (
            <Panel key={k.childId} title={`${k.firstName} ${k.lastName}`}
              description={r ? (r.status === "published" ? `Dərc olunub: ${fmtDateTime(r.publishedAt)}` : "Qaralama") : "Hesabat yoxdur"}
              actions={<span className="flex gap-1.5">{k.status && <Status value={k.status} />}{r && <Status value={r.status} />}</span>}>
              {d.canWrite ? (
                <ActionForm action={saveDailyReportAction} resetOnSuccess={false} className="space-y-3">
                  <input type="hidden" name="org" value={org} /><input type="hidden" name="classroomId" value={d.room!.id} />
                  <input type="hidden" name="childId" value={k.childId} /><input type="hidden" name="date" value={date} />
                  <FormField name="mood" label="Əhval">
                    <NativeSelect defaultValue={r?.mood ?? ""}><option value="">—</option>{MOODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</NativeSelect>
                  </FormField>
                  <FormField name="summary" label="Günün xülasəsi"><Textarea rows={3} maxLength={2000} defaultValue={r?.summary ?? ""} /></FormField>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <FormField name="meals" label="Qidalanma" optional><Input maxLength={300} defaultValue={e("meal")} /></FormField>
                    <FormField name="nap" label="Yuxu" optional><Input maxLength={120} defaultValue={e("nap")} /></FormField>
                    <FormField name="activities" label="Fəaliyyətlər" optional><Input maxLength={500} defaultValue={e("activity")} /></FormField>
                  </div>
                  {r?.status !== "published" && <CheckField name="publish" label="Dərc et və valideynlərə bildir" />}
                  <SubmitButton size="sm">{r?.status === "published" ? "Düzəlişi saxla" : "Saxla"}</SubmitButton>
                </ActionForm>
              ) : r ? (
                <div className="space-y-1 text-sm"><p>{r.summary}</p>{r.entries?.map((x, i) => <p key={i} className="text-charcoal-600">{x.text}</p>)}</div>
              ) : <p className="text-sm text-charcoal-500">Hesabat yazılmayıb.</p>}
            </Panel>
          );
        })}
      </div>
    </div>
  );
}
