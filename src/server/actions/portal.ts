"use server";
import { z } from "zod";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, requireViewer } from "../auth/viewer";
import { AppError } from "../http/errors";
import { RATE_LIMITS } from "../http/rate-limit";
import { reportPayment } from "../repositories/finance";
import { parseMinor } from "@/lib/money";
import { formObject, limitAction, runAction, type ActionState } from "./result";

const id = z.guid();
const amount = z.string().transform((v, ctx) => {
  const m = parseMinor(v);
  if (m === null || m <= 0) { ctx.addIssue({ code: "custom", message: "Məbləği düzgün yazın (məs. 150 və ya 150,50)" }); return z.NEVER; }
  return m;
});

/** A guardian reports a payment made to the kindergarten. It counts only after staff confirm it. */
export async function reportPaymentAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireViewer("/valideyn");
    const v = z.object({
      childId: id, methodId: z.guid("Ödəniş üsulunu seçin"), amount, paidOn: z.iso.date("Tarixi seçin"),
      reference: z.string().max(120).optional(), invoiceId: z.guid().optional(), requestKey: z.guid().optional(),
    }).parse(formObject(fd));
    await limitAction(RATE_LIMITS.paymentReport, actor.userId);
    await db((tx) => reportPayment(tx, { childId: v.childId, methodId: v.methodId, amountMinor: v.amount, paidOn: v.paidOn, reference: v.reference, invoiceId: v.invoiceId, requestKey: v.requestKey }));
    revalidatePath(`/valideyn/usaq/${v.childId}/maliyye`);
    return "Ödəniş bildirildi. Bağça təsdiqlədikdən sonra balansınızda nəzərə alınacaq.";
  });
}

export async function startConversationAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  let convId: string | undefined;
  const r = await runAction(async () => {
    const actor = await requireViewer("/valideyn/mesajlar");
    const v = z.object({ childId: id, subject: z.string().trim().min(2, "Mövzunu yazın").max(200), body: z.string().trim().min(1, "Mesajı yazın").max(4000) }).parse(formObject(fd));
    await limitAction(RATE_LIMITS.message, actor.userId);
    const [row] = await db((tx) => tx<{ id: string }[]>`select public.start_conversation(${v.childId}, ${v.subject}, ${v.body}) as id`);
    convId = row?.id;
  });
  if (r?.ok && convId) redirect(`${String(fd.get("base") ?? "/valideyn/mesajlar").replace(/[^\w/-]/g, "")}/${convId}`);
  return r;
}

/** Sends a message as the current user; RLS (messages_send) requires them to be a participant. */
export async function sendMessageAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireViewer("/valideyn/mesajlar");
    const v = z.object({ conversationId: id, body: z.string().trim().min(1, "Mesajı yazın").max(4000) }).parse(formObject(fd));
    await limitAction(RATE_LIMITS.message, actor.userId);
    await db((tx) => tx`
      insert into public.messages (conversation_id, organization_id, sender_id, body)
      select c.id, c.organization_id, ${actor.userId}, ${v.body} from public.conversations c where c.id = ${v.conversationId}`.then((res) => {
        if (res.count !== 1) throw new AppError("NOT_FOUND", "Conversation not found.");
      }));
    revalidatePath(`/valideyn/mesajlar/${v.conversationId}`);
    revalidatePath(`/app`, "layout");
    return "Göndərildi.";
  });
}

export async function markAllReadAction(_p: ActionState): Promise<ActionState> {
  return runAction(async () => {
    await requireViewer("/valideyn/bildirisler");
    await db((tx) => tx`update public.notifications set read_at = now() where read_at is null`);
    revalidatePath("/", "layout");
    return "Hamısı oxunmuş kimi qeyd edildi.";
  });
}

const CATEGORIES = ["attendance", "daily_report", "finance", "enrollment", "messages", "announcements"] as const;

/** Notification preferences: in-app on by default, e-mail off by default (opt-in). */
export async function savePreferencesAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireViewer("/valideyn/bildirisler");
    await db(async (tx) => {
      for (const c of CATEGORIES) {
        for (const channel of ["in_app", "email"] as const) {
          const enabled = fd.get(`${c}:${channel}`) === "on";
          await tx`
            insert into public.notification_preferences (user_id, category, channel, enabled)
            values (${actor.userId}, ${c}, ${channel}::public.notification_channel, ${enabled})
            on conflict (user_id, category, channel) do update set enabled = excluded.enabled`;
        }
      }
    });
    return "Bildiriş ayarları yadda saxlanıldı.";
  });
}
