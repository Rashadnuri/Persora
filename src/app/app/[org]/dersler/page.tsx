import { PageHeader } from "@/components/patterns/page-header";
import { ActionButton, ActionForm, CheckField, NativeSelect, SubmitButton } from "@/components/app/action-form";
import { FormField } from "@/components/app/form-field";
import { Empty, Panel, bakuToday, fmtDate } from "@/components/app/kit";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { createLessonPlanAction, deleteLessonPlanAction } from "@/server/actions/org";
import { db } from "@/server/auth/viewer";
import { classroomsWith } from "@/server/queries/org";
import { requireOrgCap } from "@/server/auth/org-access";

export const metadata = { title: "Dərs planları" };

export default async function LessonPlansPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ qrup?: string }> }) {
  const { org } = await params;
  await requireOrgCap(org, "lesson.read");
  const sp = await searchParams;
  const d = await db(async (tx) => {
    const rooms = await classroomsWith(tx, org, "lesson.read");
    const writable = await classroomsWith(tx, org, "lesson.write");
    const room = rooms.find((r) => r.id === sp.qrup);
    const plans = await tx<{ id: string; classroomId: string; classroomName: string; date: string; title: string; objectives: string | null;
      activities: { title?: string }[]; materials: string | null; visibility: string }[]>`
      select p.id, p.classroom_id, c.name as classroom_name, p.date::text, p.title, p.objectives, p.activities, p.materials, p.visibility::text
      from public.lesson_plans p join public.classrooms c on c.id = p.classroom_id
      where p.organization_id = ${org} ${room ? tx`and p.classroom_id = ${room.id}` : tx``}
        and p.date >= ${bakuToday()}::date - 14
      order by p.date desc, c.name limit 100`;
    return { rooms, writable, plans };
  });
  const canWrite = new Set(d.writable.map((r) => r.id));
  return (
    <div className="space-y-6">
      <PageHeader title="Dərs planları" description="Son 14 gün və gələcək planlar. Valideynlərlə paylaşılan planlar uşağın valideyn kabinetində görünür." />
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <div className="space-y-3">
          <form method="get" className="flex gap-2">
            <NativeSelect name="qrup" defaultValue={sp.qrup ?? ""} aria-label="Qrup" className="max-w-72">
              <option value="">Bütün qruplar</option>{d.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </NativeSelect>
            <button type="submit" className="rounded-md border px-3 text-sm font-medium hover:bg-accent">Süz</button>
          </form>
          {d.plans.length === 0 ? <Empty>Plan yoxdur.</Empty> : d.plans.map((p) => (
            <Panel key={p.id} title={p.title} description={`${fmtDate(p.date)} · ${p.classroomName} · ${p.visibility === "guardians" ? "valideynlərlə paylaşılır" : "daxili"}`}
              actions={canWrite.has(p.classroomId) ? <ActionButton action={deleteLessonPlanAction} fields={{ org, planId: p.id }} confirm="Plan silinsin?">Sil</ActionButton> : null}>
              {p.objectives && <p className="text-sm whitespace-pre-line">{p.objectives}</p>}
              {p.activities.length > 0 && <ul className="mt-2 list-disc pl-5 text-sm">{p.activities.map((a, i) => <li key={i}>{a.title}</li>)}</ul>}
              {p.materials && <p className="mt-2 text-[13px] text-charcoal-500">Materiallar: {p.materials}</p>}
            </Panel>
          ))}
        </div>
        {d.writable.length > 0 && (
          <Panel title="Yeni plan">
            <ActionForm action={createLessonPlanAction} className="space-y-3">
              <input type="hidden" name="org" value={org} />
              <FormField name="classroomId" label="Qrup"><NativeSelect defaultValue={d.writable[0]!.id}>{d.writable.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</NativeSelect></FormField>
              <FormField name="date" label="Tarix"><Input type="date" defaultValue={bakuToday()} /></FormField>
              <FormField name="title" label="Mövzu"><Input maxLength={200} /></FormField>
              <FormField name="objectives" label="Məqsədlər" optional><Textarea rows={2} maxLength={2000} /></FormField>
              <FormField name="activities" label="Fəaliyyətlər" hint="Hər sətirdə bir fəaliyyət" optional><Textarea rows={3} maxLength={2000} /></FormField>
              <FormField name="materials" label="Materiallar" optional><Input maxLength={1000} /></FormField>
              <CheckField name="shareWithGuardians" label="Valideynlərlə paylaş" />
              <SubmitButton>Planı əlavə et</SubmitButton>
            </ActionForm>
          </Panel>
        )}
      </div>
    </div>
  );
}
