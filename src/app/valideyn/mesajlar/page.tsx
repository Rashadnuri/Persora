import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/patterns/page-header";
import { ActionForm, NativeSelect, SubmitButton } from "@/components/app/action-form";
import { FormField } from "@/components/app/form-field";
import { Empty, Panel } from "@/components/app/kit";
import { ThreadList } from "@/components/app/messaging";
import { startConversationAction } from "@/server/actions/portal";
import { db, requireViewer } from "@/server/auth/viewer";
import { listConversations } from "@/server/queries/messaging";
import { myChildren } from "@/server/queries/portal";

export const metadata = { title: "Mesajlar" };

export default async function MessagesPage() {
  const actor = await requireViewer("/valideyn/mesajlar");
  const { convs, kids } = await db(async (tx) => ({ convs: await listConversations(tx, actor.userId), kids: (await myChildren(tx, actor.userId)).filter((c) => c.canMessage) }));
  return (
    <div className="space-y-6">
      <PageHeader title="Mesajlar" description="Uşağınızın müəllimləri ilə yazışma." />
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <ThreadList items={convs} base="/valideyn/mesajlar" />
        <Panel title="Yeni mesaj" description="Mesaj uşağın qrup müəllimlərinə və mesaj icazəsi olan valideynlərə çatır.">
          {kids.length === 0 ? <Empty>Mesaj göndərmək üçün bağlı uşaq və ya icazə yoxdur.</Empty> : (
            <ActionForm action={startConversationAction} className="space-y-3">
              <input type="hidden" name="base" value="/valideyn/mesajlar" />
              <FormField name="childId" label="Uşaq">
                <NativeSelect defaultValue={kids[0]!.id}>{kids.map((k) => <option key={k.id} value={k.id}>{k.firstName} {k.lastName} · {k.organizationName}</option>)}</NativeSelect>
              </FormField>
              <FormField name="subject" label="Mövzu"><Input maxLength={200} /></FormField>
              <FormField name="body" label="Mesaj"><Textarea rows={4} maxLength={4000} /></FormField>
              <SubmitButton pendingLabel="Göndərilir…">Göndər</SubmitButton>
            </ActionForm>
          )}
        </Panel>
      </div>
    </div>
  );
}
