import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/patterns/page-header";
import { ActionForm, NativeSelect, SubmitButton } from "@/components/app/action-form";
import { FormField } from "@/components/app/form-field";
import { Empty, Panel, Status, fmtDateTime } from "@/components/app/kit";
import { moderateReviewAction } from "@/server/actions/admin";
import { db, requirePlatformAdmin } from "@/server/auth/viewer";

export const metadata = { title: "Rəylər" };

export default async function AdminReviews({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requirePlatformAdmin();
  const sp = await searchParams;
  const status = ["pending", "published", "rejected", "hidden"].includes(sp.status ?? "") ? sp.status! : "pending";
  const rows = await db((tx) => tx<{ id: string; rating: number; body: string; status: string; listingName: string; createdAt: Date; moderationNote: string | null }[]>`
    select r.id, r.rating, r.body, r.status::text, l.name as listing_name, r.created_at, r.moderation_note
    from public.reviews r join public.listings l on l.id = r.listing_id
    where r.status = ${status}::public.review_status order by r.created_at limit 200`);
  return (
    <div className="space-y-6">
      <PageHeader title="Rəylər" description="Rəyləri yalnız həmin bağçada qeydiyyatı təsdiqlənmiş ailələr yaza bilər. Dərc olunan rəylər reytinqi yenidən hesablayır." />
      <form method="get" className="flex gap-2">
        <NativeSelect name="status" defaultValue={status} aria-label="Status" className="max-w-56"><option value="pending">Gözləyir</option><option value="published">Dərc olunub</option><option value="rejected">Rədd edilib</option><option value="hidden">Gizlədilib</option></NativeSelect>
        <button type="submit" className="rounded-md border px-3 text-sm font-medium hover:bg-accent">Süz</button>
      </form>
      {rows.length === 0 && <Empty>Rəy yoxdur.</Empty>}
      {rows.map((r) => (
        <Panel key={r.id} title={<span className="flex items-center gap-2">{r.listingName} · {r.rating} / 5 <Status value={r.status} /></span>} description={fmtDateTime(r.createdAt)}>
          <p className="mb-3 text-sm whitespace-pre-line">{r.body}</p>
          {r.moderationNote && <p className="mb-3 text-[13px] text-charcoal-600">Moderasiya qeydi: {r.moderationNote}</p>}
          <ActionForm action={moderateReviewAction} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="reviewId" value={r.id} />
            <FormField name="status" label="Qərar" className="w-40"><NativeSelect defaultValue={r.status === "published" ? "hidden" : "published"}><option value="published">Dərc et</option><option value="rejected">Rədd et</option><option value="hidden">Gizlət</option></NativeSelect></FormField>
            <FormField name="note" label="Qeyd" optional className="min-w-64 flex-1"><Input maxLength={1000} /></FormField>
            <SubmitButton size="sm">Tətbiq et</SubmitButton>
          </ActionForm>
        </Panel>
      ))}
    </div>
  );
}
