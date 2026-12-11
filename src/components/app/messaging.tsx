import Link from "next/link";
import { MessageSquare } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { ActionForm, SubmitButton } from "@/components/app/action-form";
import { FormField } from "@/components/app/form-field";
import { Empty, fmtDateTime } from "@/components/app/kit";
import { sendMessageAction } from "@/server/actions/portal";
import { cn } from "@/lib/utils";

type Conv = { id: string; subject: string; childName: string | null; organizationName: string | null; lastMessageAt: Date | null; unread: boolean; lastBody: string | null };

export function ThreadList({ items, base }: { items: Conv[]; base: string }) {
  if (items.length === 0) return <Empty>Hələ yazışma yoxdur.</Empty>;
  return (
    <ul className="divide-y rounded-lg border bg-card">
      {items.map((c) => (
        <li key={c.id}>
          <Link href={`${base}/${c.id}`} className="flex items-start gap-3 px-4 py-3 hover:bg-ivory-50">
            <MessageSquare className={cn("mt-0.5 size-4 shrink-0", c.unread ? "text-forest-700" : "text-charcoal-400")} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className={cn("block truncate text-sm", c.unread ? "font-semibold text-charcoal-900" : "text-charcoal-800")}>{c.subject}</span>
              <span className="block truncate text-[12px] text-charcoal-500">{[c.childName, c.organizationName].filter(Boolean).join(" · ")}</span>
              {c.lastBody && <span className="mt-0.5 block truncate text-[13px] text-charcoal-600">{c.lastBody}</span>}
            </span>
            <span className="shrink-0 text-[12px] text-charcoal-500">{fmtDateTime(c.lastMessageAt)}</span>
            {c.unread && <span className="sr-only">oxunmamış</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function ThreadView({ thread, me }: {
  thread: { id: string; subject: string; childName: string | null; organizationName: string | null; messages: { id: string; senderId: string; body: string; createdAt: Date; senderName: string | null; side: string | null }[]; participants: { userId: string; side: string; name: string | null }[] };
  me: string;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="font-display text-xl font-semibold text-navy-800">{thread.subject}</h1>
        <p className="text-[13px] text-charcoal-500">{[thread.childName, thread.organizationName].filter(Boolean).join(" · ")} · {thread.participants.length} iştirakçı</p>
      </div>
      <ol className="space-y-3" aria-label="Mesajlar">
        {thread.messages.map((m) => {
          const mine = m.senderId === me;
          return (
            <li key={m.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
              <div className={cn("max-w-[85%] rounded-lg px-3.5 py-2.5 text-sm sm:max-w-[70%]", mine ? "bg-navy-800 text-white" : "border bg-card text-charcoal-800")}>
                <p className={cn("mb-0.5 text-[11px] font-medium", mine ? "text-navy-200" : "text-charcoal-500")}>
                  {mine ? "Siz" : m.senderName ?? (m.side === "staff" ? "Bağça əməkdaşı" : "Valideyn")} · {fmtDateTime(m.createdAt)}
                </p>
                <p className="whitespace-pre-line">{m.body}</p>
              </div>
            </li>
          );
        })}
      </ol>
      <ActionForm action={sendMessageAction} className="space-y-2 rounded-lg border bg-card p-3">
        <input type="hidden" name="conversationId" value={thread.id} />
        <FormField name="body" label="Cavab"><Textarea rows={3} maxLength={4000} placeholder="Mesajınızı yazın" /></FormField>
        <div className="flex justify-end"><SubmitButton pendingLabel="Göndərilir…">Göndər</SubmitButton></div>
      </ActionForm>
    </div>
  );
}
