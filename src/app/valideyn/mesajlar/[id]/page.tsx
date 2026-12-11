import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { ThreadView } from "@/components/app/messaging";
import { db, requireViewer } from "@/server/auth/viewer";
import { getThread } from "@/server/queries/messaging";

export const metadata = { title: "Yazışma" };

export default async function ThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireViewer(`/valideyn/mesajlar/${id}`);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const thread = await db((tx) => getThread(tx, id, actor.userId));
  if (!thread) notFound();
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/valideyn/mesajlar" className="inline-flex items-center gap-1 text-[13px] font-medium text-charcoal-600 hover:text-navy-800"><ChevronLeft className="size-4" aria-hidden /> Mesajlar</Link>
      <ThreadView thread={thread} me={actor.userId} />
    </div>
  );
}
