import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/patterns/page-header";
import { ActionButton, ActionForm, CheckField, NativeSelect, SubmitButton } from "@/components/app/action-form";
import { FormField } from "@/components/app/form-field";
import { Empty, Panel, Status, fmtDateTime } from "@/components/app/kit";
import { createAnnouncementAction, publishAnnouncementAction } from "@/server/actions/org";
import { db } from "@/server/auth/viewer";
import { branches, classrooms } from "@/server/queries/org";
import { requireOrgCap } from "@/server/auth/org-access";

export const metadata = { title: "Elanlar" };

export default async function OrgAnnouncements({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  await requireOrgCap(org, "announcement.manage");
  const d = await db(async (tx) => ({
    rows: await tx<{ id: string; title: string; body: string; status: string; isUrgent: boolean; publishedAt: Date | null; createdAt: Date; scope: string | null }[]>`
      select a.id, a.title, a.body, a.status::text, a.is_urgent, a.published_at, a.created_at, coalesce(c.name, b.name) as scope
      from public.announcements a left join public.branches b on b.id = a.branch_id left join public.classrooms c on c.id = a.classroom_id
      where a.organization_id = ${org} and a.deleted_at is null order by a.created_at desc limit 100`,
    branches: await branches(tx, org), rooms: await classrooms(tx, org),
  }));
  return (
    <div className="space-y-6">
      <PageHeader title="Elanlar" description="Dərc olunan elan seçilmiş auditoriyadakı valideynlərə bildiriş kimi çatır." />
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <div className="space-y-3">
          {d.rows.length === 0 && <Empty>Elan yoxdur.</Empty>}
          {d.rows.map((a) => (
            <Panel key={a.id} title={<span className="flex flex-wrap items-center gap-2">{a.title}<Status value={a.status} /></span>}
              description={`${a.scope ?? "Bütün təşkilat"} · ${a.publishedAt ? `dərc: ${fmtDateTime(a.publishedAt)}` : `yaradılıb: ${fmtDateTime(a.createdAt)}`}${a.isUrgent ? " · təcili" : ""}`}
              actions={a.status === "draft" ? <ActionButton action={publishAnnouncementAction} fields={{ org, announcementId: a.id }} variant="primary" confirm="Elan dərc olunsun? Valideynlərə bildiriş göndəriləcək.">Dərc et</ActionButton> : null}>
              <p className="text-sm whitespace-pre-line">{a.body}</p>
            </Panel>
          ))}
        </div>
        <Panel title="Yeni elan">
          <ActionForm action={createAnnouncementAction} className="space-y-3">
            <input type="hidden" name="org" value={org} />
            <FormField name="scope" label="Auditoriya">
              <NativeSelect defaultValue="">
                <option value="">Bütün təşkilat</option>
                <optgroup label="Filial">{d.branches.map((b) => <option key={b.id} value={`b:${b.id}`}>{b.name}</option>)}</optgroup>
                <optgroup label="Qrup">{d.rooms.map((r) => <option key={r.id} value={`c:${r.id}`}>{r.name} · {r.branchName}</option>)}</optgroup>
              </NativeSelect>
            </FormField>
            <FormField name="title" label="Başlıq"><Input maxLength={200} /></FormField>
            <FormField name="body" label="Mətn"><Textarea rows={5} maxLength={5000} /></FormField>
            <CheckField name="isUrgent" label="Təcili" />
            <CheckField name="publish" label="Dərhal dərc et" defaultChecked />
            <SubmitButton>Yadda saxla</SubmitButton>
          </ActionForm>
        </Panel>
      </div>
    </div>
  );
}
