import Link from "next/link";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/patterns/page-header";
import { ActionButton, ActionForm, CheckField, NativeSelect, SubmitButton } from "@/components/app/action-form";
import { FormField } from "@/components/app/form-field";
import { Empty, Panel } from "@/components/app/kit";
import { assignClassroomStaffAction, createClassroomAction, removeClassroomStaffAction, updateClassroomAction } from "@/server/actions/org";
import { db } from "@/server/auth/viewer";
import { activeMembers, branches, classrooms, orgCapabilities } from "@/server/queries/org";
import { requireOrgCap } from "@/server/auth/org-access";

export const metadata = { title: "Qruplar" };

export default async function ClassroomsPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  await requireOrgCap(org, "child.read", "classroom.manage");
  const d = await db(async (tx) => {
    const caps = await orgCapabilities(tx, org);
    return { caps, rooms: await classrooms(tx, org), branches: await branches(tx, org), members: caps.has("classroom.manage") ? await activeMembers(tx, org) : [] };
  });
  const manage = d.caps.has("classroom.manage");
  return (
    <div className="space-y-6">
      <PageHeader title="Qruplar" description="Tutum, doluluq və təyin olunmuş əməkdaşlar. Müəllim və köməkçilər yalnız təyin olunduqları qrupların məlumatlarını görür." />
      {d.rooms.length === 0 && <Empty>Hələ qrup yoxdur.</Empty>}
      <div className="grid gap-4 lg:grid-cols-2">
        {d.rooms.map((r) => (
          <Panel key={r.id} title={r.name} description={`${r.branchName} · ${r.enrolled} / ${r.capacity} yer dolu`}
            actions={d.caps.has("child.read") ? <Link className="inline-flex min-h-6 items-center text-sm font-medium text-forest-700 hover:underline" href={`/app/${org}/usaqlar?qrup=${r.id}`}>Uşaqlar</Link> : null}>
            <div className="mb-3 h-2 overflow-hidden rounded-full bg-charcoal-100" role="img" aria-label={`Doluluq ${r.enrolled} / ${r.capacity}`}>
              <div className={r.enrolled >= r.capacity ? "h-full bg-danger-600" : "h-full bg-forest-600"} style={{ width: `${Math.min(100, (r.enrolled / r.capacity) * 100)}%` }} />
            </div>
            <p className="mb-1 text-[13px] font-semibold text-charcoal-700">Əməkdaşlar</p>
            {r.staff.length === 0 ? <p className="text-sm text-charcoal-500">Təyin olunmayıb.</p> : (
              <ul className="space-y-1.5">
                {r.staff.map((s) => (
                  <li key={s.memberId} className="flex items-center justify-between gap-2 text-sm">
                    <span>{s.name ?? "Adsız"}{s.isLead && <span className="text-charcoal-500"> · aparıcı</span>}</span>
                    {manage && <ActionButton action={removeClassroomStaffAction} fields={{ org, classroomId: r.id, memberId: s.memberId }} confirm="Təyinat silinsin? Əməkdaş bu qrupa girişini itirəcək.">Sil</ActionButton>}
                  </li>
                ))}
              </ul>
            )}
            {manage && (
              <div className="mt-4 grid gap-4 border-t pt-4 sm:grid-cols-2">
                <ActionForm action={assignClassroomStaffAction} className="space-y-2">
                  <input type="hidden" name="org" value={org} /><input type="hidden" name="classroomId" value={r.id} />
                  <FormField name="memberId" label="Əməkdaş təyin et">
                    <NativeSelect defaultValue=""><option value="">Seçin</option>{d.members.map((m) => <option key={m.memberId} value={m.memberId}>{m.name ?? m.email} ({m.roles.join(", ")})</option>)}</NativeSelect>
                  </FormField>
                  <CheckField name="isLead" label="Aparıcı müəllim" />
                  <SubmitButton size="sm" variant="outline">Təyin et</SubmitButton>
                </ActionForm>
                <ActionForm action={updateClassroomAction} resetOnSuccess={false} className="space-y-2">
                  <input type="hidden" name="org" value={org} /><input type="hidden" name="classroomId" value={r.id} />
                  <FormField name="name" label="Ad"><Input defaultValue={r.name} maxLength={80} /></FormField>
                  <FormField name="capacity" label="Tutum"><Input type="number" min={1} max={60} defaultValue={r.capacity} /></FormField>
                  <SubmitButton size="sm" variant="outline">Yenilə</SubmitButton>
                </ActionForm>
              </div>
            )}
          </Panel>
        ))}
      </div>
      {manage && (
        <Panel title="Yeni qrup">
          <ActionForm action={createClassroomAction} className="grid gap-3 sm:grid-cols-4">
            <input type="hidden" name="org" value={org} />
            <FormField name="branchId" label="Filial"><NativeSelect defaultValue={d.branches[0]?.id}>{d.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</NativeSelect></FormField>
            <FormField name="name" label="Ad"><Input maxLength={80} placeholder="Məs. Kiçik qrup" /></FormField>
            <FormField name="capacity" label="Tutum"><Input type="number" min={1} max={60} defaultValue={15} /></FormField>
            <div className="flex items-end"><SubmitButton>Yarat</SubmitButton></div>
          </ActionForm>
        </Panel>
      )}
    </div>
  );
}
