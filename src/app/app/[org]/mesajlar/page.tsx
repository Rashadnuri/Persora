import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/patterns/page-header";
import { ActionForm, NativeSelect, SubmitButton } from "@/components/app/action-form";
import { FormField } from "@/components/app/form-field";
import { Panel } from "@/components/app/kit";
import { ThreadList } from "@/components/app/messaging";
import { startConversationAction } from "@/server/actions/portal";
import { db, requireViewer } from "@/server/auth/viewer";
import { listConversations } from "@/server/queries/messaging";
import { childPicker, orgCapabilities } from "@/server/queries/org";
import { orgAccess } from "@/server/auth/org-access";

export const metadata = { title: "Mesajlar" };

export default async function OrgMessages({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  await orgAccess(org);
  const actor = await requireViewer(`/app/${org}/mesajlar`);
  const d = await db(async (tx) => {
    const caps = await orgCapabilities(tx, org);
    return { caps, convs: await listConversations(tx, actor.userId, org), kids: caps.has("message.staff") ? await childPicker(tx, org) : [] };
  });
  const base = `/app/${org}/mesajlar`;
  return (
    <div className="space-y-6">
      <PageHeader title="Mesajlar" description="Uşaq üzrə yazışmalar. İştirakçılar: mesaj icazəsi olan valideynlər və qrupun müəllimləri." />
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <ThreadList items={d.convs} base={base} />
        {d.caps.has("message.staff") && (
          <Panel title="Yeni yazışma">
            <ActionForm action={startConversationAction} className="space-y-3">
              <input type="hidden" name="base" value={base} />
              <FormField name="childId" label="Uşaq"><NativeSelect defaultValue=""><option value="">Seçin</option>{d.kids.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</NativeSelect></FormField>
              <FormField name="subject" label="Mövzu"><Input maxLength={200} /></FormField>
              <FormField name="body" label="Mesaj"><Textarea rows={4} maxLength={4000} /></FormField>
              <SubmitButton pendingLabel="Göndərilir…">Göndər</SubmitButton>
            </ActionForm>
          </Panel>
        )}
      </div>
    </div>
  );
}
