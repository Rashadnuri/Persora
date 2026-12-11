import "server-only";
import type { Tx } from "../db/client";

/** Conversations the caller participates in (RLS: is_participant). Optional organization filter for staff. */
export async function listConversations(tx: Tx, userId: string, orgId?: string) {
  return tx<{ id: string; subject: string; childName: string | null; organizationName: string | null; lastMessageAt: Date | null; unread: boolean; lastBody: string | null }[]>`
    select c.id, c.subject, ch.first_name || ' ' || ch.last_name as child_name, o.display_name as organization_name, c.last_message_at,
           coalesce(p.last_read_at is null or p.last_read_at < c.last_message_at, false) as unread,
           (select m.body from public.messages m where m.conversation_id = c.id and m.deleted_at is null order by m.created_at desc limit 1) as last_body
    from public.conversations c
    join public.conversation_participants p on p.conversation_id = c.id and p.user_id = ${userId}
    left join public.children ch on ch.id = c.child_id
    left join public.organizations o on o.id = c.organization_id
    where (${orgId ?? null}::uuid is null or c.organization_id = ${orgId ?? null})
    order by c.last_message_at desc nulls last limit 100`;
}

export async function getThread(tx: Tx, conversationId: string, userId: string) {
  const [conv] = await tx<{ id: string; subject: string; organizationId: string; childName: string | null; organizationName: string | null }[]>`
    select c.id, c.subject, c.organization_id, ch.first_name || ' ' || ch.last_name as child_name, o.display_name as organization_name
    from public.conversations c
    join public.conversation_participants p on p.conversation_id = c.id and p.user_id = ${userId}
    left join public.children ch on ch.id = c.child_id
    left join public.organizations o on o.id = c.organization_id
    where c.id = ${conversationId}`;
  if (!conv) return null;
  const messages = await tx<{ id: string; senderId: string; body: string; createdAt: Date; senderName: string | null; side: string | null }[]>`
    select m.id, m.sender_id, m.body, m.created_at, coalesce(pr.full_name, g.full_name) as sender_name, p.side
    from public.messages m
    left join public.conversation_participants p on p.conversation_id = m.conversation_id and p.user_id = m.sender_id
    left join public.profiles pr on pr.id = m.sender_id
    left join lateral (select gg.full_name from public.guardians gg where gg.user_id = m.sender_id and gg.organization_id = m.organization_id limit 1) g on true
    where m.conversation_id = ${conversationId} and m.deleted_at is null
    order by m.created_at asc limit 500`;
  const participants = await tx<{ userId: string; side: string; name: string | null }[]>`
    select p.user_id, p.side, pr.full_name as name from public.conversation_participants p left join public.profiles pr on pr.id = p.user_id
    where p.conversation_id = ${conversationId}`;
  // Reading a thread marks it read for this participant (own row only; RLS conv_parts_self_update).
  await tx`update public.conversation_participants set last_read_at = now() where conversation_id = ${conversationId} and user_id = ${userId}`;
  return { ...conv, messages, participants };
}
