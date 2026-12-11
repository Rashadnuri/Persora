import Link from "next/link";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/patterns/page-header";
import { ActionForm, NativeSelect, SubmitButton } from "@/components/app/action-form";
import { FormField } from "@/components/app/form-field";
import { Empty, Panel, Status, fmtDateTime } from "@/components/app/kit";
import { moderateListingAction } from "@/server/actions/admin";
import { db, requirePlatformAdmin } from "@/server/auth/viewer";

export const metadata = { title: "Bazar profilləri" };

export default async function AdminListings({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requirePlatformAdmin();
  const sp = await searchParams;
  const status = ["draft", "pending_review", "published", "unpublished", "rejected"].includes(sp.status ?? "") ? sp.status! : "pending_review";
  const rows = await db((tx) => tx<{ id: string; slug: string; name: string; status: string; headline: { az?: string }; orgName: string; orgStatus: string; isDemo: boolean; updatedAt: Date }[]>`
    select l.id, l.slug, l.name, l.status::text, l.headline, o.display_name as org_name, o.status::text as org_status, l.is_demo, l.updated_at
    from public.listings l join public.organizations o on o.id = l.organization_id
    where l.status = ${status}::public.listing_status order by l.updated_at desc limit 200`);
  return (
    <div className="space-y-6">
      <PageHeader title="Bazar profilləri" description="Təsdiqlənmiş (aktiv) təşkilatların yeni və dəyişdirilmiş profilləri burada dərc olunur. Təşkilat aktiv deyilsə, dərc mümkün deyil." />
      <form method="get" className="flex gap-2">
        <NativeSelect name="status" defaultValue={status} aria-label="Status" className="max-w-56">
          <option value="pending_review">Moderasiyada</option><option value="published">Dərc olunub</option><option value="unpublished">Dərcdən çıxarılıb</option><option value="rejected">Rədd edilib</option><option value="draft">Qaralama</option>
        </NativeSelect>
        <button type="submit" className="rounded-md border px-3 text-sm font-medium hover:bg-accent">Süz</button>
      </form>
      {rows.length === 0 && <Empty>Profil yoxdur.</Empty>}
      {rows.map((l) => (
        <Panel key={l.id} title={<span className="flex flex-wrap items-center gap-2">{l.name}<Status value={l.status} />{l.isDemo && <span className="text-[12px] text-charcoal-500">DEMO</span>}</span>}
          description={<>{l.orgName} · təşkilat: <Status value={l.orgStatus} /> · yenilənib {fmtDateTime(l.updatedAt)}</>}
          actions={l.status === "published" ? <Link className="text-sm font-medium text-forest-700 hover:underline" href={`/bagcalar/${l.slug}`}>Bax</Link> : null}>
          <p className="mb-3 text-sm text-charcoal-700">{l.headline.az}</p>
          <ActionForm action={moderateListingAction} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="listingId" value={l.id} />
            <FormField name="status" label="Qərar" className="w-44">
              <NativeSelect defaultValue={l.status === "published" ? "unpublished" : "published"}><option value="published">Dərc et</option><option value="rejected">Rədd et</option><option value="unpublished">Dərcdən çıxar</option></NativeSelect>
            </FormField>
            <FormField name="note" label="Qeyd" optional className="min-w-64 flex-1"><Input maxLength={1000} /></FormField>
            <SubmitButton size="sm">Tətbiq et</SubmitButton>
          </ActionForm>
        </Panel>
      ))}
    </div>
  );
}
