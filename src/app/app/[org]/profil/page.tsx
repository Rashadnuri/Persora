import Link from "next/link";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/patterns/page-header";
import { ActionButton, ActionForm, NativeSelect, SubmitButton } from "@/components/app/action-form";
import { FormField } from "@/components/app/form-field";
import { Empty, Panel, Status, fmtDate } from "@/components/app/kit";
import { addProgramAction, deleteProgramAction, respondReviewAction, saveListingAction, setListingStatusAction } from "@/server/actions/org";
import { db } from "@/server/auth/viewer";
import { getReference } from "@/server/queries/marketplace";
import { branches, orgCapabilities, orgSummary } from "@/server/queries/org";
import { formatMoney } from "@/lib/format";
import { requireOrgCap } from "@/server/auth/org-access";

export const metadata = { title: "Bazar profili" };
type L = { id: string; branchId: string; slug: string; status: string; name: string; headline: { az?: string }; description: { az?: string };
  cityId: number | null; districtId: number | null; ageMinMonths: number | null; ageMaxMonths: number | null; priceFromMinor: number | null; priceToMinor: number | null;
  languages: string[]; serviceIds: number[]; approachIds: number[]; contactPhone: string | null; contactEmail: string | null;
  dailySchedule: { time?: string; title?: { az?: string } }[]; facilities: string[]; availabilityOverride: string | null; ratingAvg: string | null; ratingCount: number };
const minorToText = (m: number | null) => (m === null ? "" : (m % 100 === 0 ? String(m / 100) : formatMoney(m, { decimals: true }).replace(/[^\d,.]/g, "")));

export default async function ListingPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ filial?: string }> }) {
  const { org } = await params;
  await requireOrgCap(org, "listing.manage", "review.respond");
  const sp = await searchParams;
  const d = await db(async (tx) => {
    const bs = await branches(tx, org);
    const branch = bs.find((b) => b.id === sp.filial) ?? bs[0];
    const [listing] = branch ? await tx<L[]>`
      select id, branch_id, slug, status::text, name, headline, description, city_id, district_id, age_min_months, age_max_months,
             price_from_minor, price_to_minor, languages, service_ids, approach_ids, contact_phone, contact_email::text, daily_schedule,
             facilities, availability_override::text, rating_avg::text, rating_count
      from public.listings where branch_id = ${branch.id}` : [];
    const programs = listing ? await tx<{ id: string; title: { az?: string }; ageMinMonths: number | null; ageMaxMonths: number | null; priceMinor: number | null }[]>`
      select id, title, age_min_months, age_max_months, price_minor from public.listing_programs where listing_id = ${listing.id} order by sort` : [];
    const reviews = listing ? await tx<{ id: string; rating: number; body: string; status: string; orgResponse: string | null; createdAt: Date }[]>`
      select id, rating, body, status::text, org_response, created_at from public.reviews where listing_id = ${listing.id} order by created_at desc limit 50` : [];
    return { bs, branch, listing: listing ?? null, programs, reviews, caps: await orgCapabilities(tx, org), ref: await getReference(tx), org: await orgSummary(tx, org) };
  });
  if (!d.branch) return <Empty>Əvvəlcə filial yaradın.</Empty>;
  const l = d.listing;
  const manage = d.caps.has("listing.manage");
  const hidden = <input type="hidden" name="org" value={org} />;
  const ageText = (a: number | null, b: number | null) => (a === null && b === null ? "" : `${a ?? 0}–${b ?? "…"} ay`);
  return (
    <div className="space-y-6">
      <PageHeader title="Bazar profili" description="Valideynlərin axtarışda gördüyü məlumat. Profil yalnız təşkilat platforma tərəfindən təsdiqləndikdən və profil yoxlamadan keçdikdən sonra ictimai görünür."
        actions={l?.status === "published" && d.org?.status === "active" && d.org.verificationStatus === "approved" ? <Link className="inline-flex min-h-6 items-center text-sm font-medium text-forest-700 hover:underline" href={`/bagcalar/${l.slug}`}>İctimai səhifəyə bax</Link> : null} />
      {d.bs.length > 1 && (
        <form method="get" className="flex gap-2">
          <NativeSelect name="filial" defaultValue={d.branch.id} aria-label="Filial" className="max-w-72">{d.bs.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</NativeSelect>
          <button type="submit" className="rounded-md border px-3 text-sm font-medium hover:bg-accent">Seç</button>
        </form>
      )}
      {l && (
        <Panel title={<span className="flex items-center gap-2">Status <Status value={l.status} /></span>}
          description={{ draft: "Qaralama: yalnız komandanız görür.", pending_review: "Platformanın yoxlamasını gözləyir.", published: "Axtarışda görünür (təşkilat aktiv və təsdiqli olduqca).", unpublished: "Axtarışdan çıxarılıb.", rejected: "Platforma tərəfindən rədd edilib; düzəldib yenidən göndərin." }[l.status]}
          actions={manage ? (
            <span className="flex gap-2">
              {["draft", "unpublished", "rejected"].includes(l.status) && <ActionButton action={setListingStatusAction} fields={{ org, listingId: l.id, status: "pending_review" }} variant="primary">Yoxlamaya göndər</ActionButton>}
              {l.status === "published" && <ActionButton action={setListingStatusAction} fields={{ org, listingId: l.id, status: "unpublished" }} confirm="Profil axtarışdan çıxarılsın?">Dərcdən çıxar</ActionButton>}
            </span>
          ) : null}>
          {l.ratingCount > 0 && <p className="text-sm">Reytinq: {l.ratingAvg} ({l.ratingCount} rəy)</p>}
        </Panel>
      )}
      {manage && (
        <Panel title={l ? "Profil məlumatları" : "Profil yarat"}>
          <ActionForm action={saveListingAction} resetOnSuccess={false} className="grid gap-4 md:grid-cols-2">
            {hidden}<input type="hidden" name="branchId" value={d.branch.id} />{l && <input type="hidden" name="listingId" value={l.id} />}
            <FormField name="name" label="Ad"><Input maxLength={120} defaultValue={l?.name ?? d.branch.name} /></FormField>
            <FormField name="slug" label="Ünvan (URL)" hint="Məs. gunes-bagcasi-yasamal"><Input maxLength={80} defaultValue={l?.slug ?? ""} /></FormField>
            <FormField name="headline" label="Qısa təsvir" className="md:col-span-2"><Input maxLength={200} defaultValue={l?.headline.az ?? ""} /></FormField>
            <FormField name="description" label="Ətraflı təsvir" optional className="md:col-span-2"><Textarea rows={5} maxLength={5000} defaultValue={l?.description.az ?? ""} /></FormField>
            <FormField name="cityId" label="Şəhər" optional>
              <NativeSelect defaultValue={String(l?.cityId ?? d.branch.cityId ?? "")}><option value="">—</option>{d.ref.cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</NativeSelect>
            </FormField>
            <FormField name="districtId" label="Rayon" optional>
              <NativeSelect defaultValue={String(l?.districtId ?? d.branch.districtId ?? "")}><option value="">—</option>
                {d.ref.cities.map((c) => <optgroup key={c.id} label={c.name}>{d.ref.districts.filter((x) => x.cityId === c.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>)}
              </NativeSelect>
            </FormField>
            <div className="grid grid-cols-2 gap-3">
              <FormField name="ageMin" label="Minimum yaş (ay)" optional><Input type="number" min={0} max={96} defaultValue={l?.ageMinMonths ?? ""} /></FormField>
              <FormField name="ageMax" label="Maksimum yaş (ay)" optional><Input type="number" min={0} max={96} defaultValue={l?.ageMaxMonths ?? ""} /></FormField>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <FormField name="priceFrom" label="Qiymət, minimum (AZN/ay)" optional><Input inputMode="decimal" defaultValue={minorToText(l?.priceFromMinor ?? null)} /></FormField>
              <FormField name="priceTo" label="Qiymət, maksimum" optional><Input inputMode="decimal" defaultValue={minorToText(l?.priceToMinor ?? null)} /></FormField>
            </div>
            <FormField name="contactPhone" label="Əlaqə telefonu" optional><Input type="tel" placeholder="+994501234567" defaultValue={l?.contactPhone ?? ""} /></FormField>
            <FormField name="contactEmail" label="Əlaqə e-poçtu" optional><Input type="email" defaultValue={l?.contactEmail ?? ""} /></FormField>
            <FormField name="availability" label="Boş yer" hint="Göstərilməzsə qrup tutumu və qeydiyyatlardan avtomatik hesablanır.">
              <NativeSelect defaultValue={l?.availabilityOverride ?? "not_stated"}><option value="not_stated">Avtomatik</option><option value="available">Yer var</option><option value="limited">Məhdud</option><option value="waitlist">Gözləmə siyahısı</option></NativeSelect>
            </FormField>
            <FormField name="facilities" label="İmkanlar" optional hint="Vergüllə ayırın"><Input maxLength={500} defaultValue={(l?.facilities ?? []).join(", ")} /></FormField>
            <fieldset className="space-y-2"><legend className="text-sm font-medium">Tədris dilləri</legend>
              <div className="flex flex-wrap gap-3">{d.ref.languages.map((x) => <label key={x.code} className="flex items-center gap-1.5 text-sm"><input type="checkbox" name="languages" value={x.code} defaultChecked={l?.languages.includes(x.code)} className="size-4 accent-forest-700" />{x.name}</label>)}</div>
            </fieldset>
            <fieldset className="space-y-2"><legend className="text-sm font-medium">Yanaşma</legend>
              <div className="flex flex-wrap gap-3">{d.ref.approaches.map((x) => <label key={x.id} className="flex items-center gap-1.5 text-sm"><input type="checkbox" name="approachIds" value={x.id} defaultChecked={l?.approachIds.includes(x.id)} className="size-4 accent-forest-700" />{x.name}</label>)}</div>
            </fieldset>
            <fieldset className="space-y-2 md:col-span-2"><legend className="text-sm font-medium">Xidmətlər</legend>
              <div className="flex flex-wrap gap-3">{d.ref.services.map((x) => <label key={x.id} className="flex items-center gap-1.5 text-sm"><input type="checkbox" name="serviceIds" value={x.id} defaultChecked={l?.serviceIds.includes(x.id)} className="size-4 accent-forest-700" />{x.name}</label>)}</div>
            </fieldset>
            <FormField name="schedule" label="Gündəlik rejim" optional hint="Hər sətirdə: 08:00 Səhər yeməyi" className="md:col-span-2">
              <Textarea rows={5} maxLength={3000} defaultValue={(l?.dailySchedule ?? []).map((s) => `${s.time ? `${s.time} ` : ""}${s.title?.az ?? ""}`).join("\n")} />
            </FormField>
            <div><SubmitButton>{l ? "Yadda saxla" : "Profil yarat"}</SubmitButton></div>
          </ActionForm>
        </Panel>
      )}
      {l && (
        <Panel title="Proqramlar və qiymətlər">
          {d.programs.length === 0 ? <Empty>Proqram əlavə edilməyib.</Empty> : (
            <ul className="divide-y">{d.programs.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span><span className="font-medium">{p.title.az}</span> <span className="text-charcoal-500">{ageText(p.ageMinMonths, p.ageMaxMonths)}{p.priceMinor !== null && ` · ${formatMoney(p.priceMinor, { decimals: true })}`}</span></span>
                {manage && <ActionButton action={deleteProgramAction} fields={{ org, programId: p.id }} confirm="Proqram silinsin?">Sil</ActionButton>}
              </li>
            ))}</ul>
          )}
          {manage && (
            <ActionForm action={addProgramAction} className="mt-4 grid gap-3 border-t pt-4 sm:grid-cols-5">
              {hidden}<input type="hidden" name="listingId" value={l.id} />
              <FormField name="title" label="Ad" className="sm:col-span-2"><Input maxLength={120} /></FormField>
              <FormField name="ageMin" label="Yaş, min (ay)" optional><Input type="number" min={0} max={96} /></FormField>
              <FormField name="ageMax" label="Yaş, max (ay)" optional><Input type="number" min={0} max={96} /></FormField>
              <FormField name="price" label="Qiymət (AZN)" optional><Input inputMode="decimal" /></FormField>
              <FormField name="description" label="Təsvir" optional className="sm:col-span-4"><Input maxLength={1000} /></FormField>
              <div className="flex items-end"><SubmitButton variant="outline">Əlavə et</SubmitButton></div>
            </ActionForm>
          )}
        </Panel>
      )}
      {l && d.reviews.length > 0 && (
        <Panel title="Rəylər" description="Rəylər yalnız qeydiyyatı təsdiqlənmiş ailələrdən qəbul edilir və platforma moderasiyasından keçir.">
          <ul className="divide-y">{d.reviews.map((r) => (
            <li key={r.id} className="space-y-2 py-3 text-sm">
              <p className="flex items-center gap-2"><span className="font-semibold">{r.rating} / 5</span><Status value={r.status} /><span className="text-charcoal-500">{fmtDate(r.createdAt)}</span></p>
              <p className="whitespace-pre-line">{r.body}</p>
              {r.orgResponse && <p className="rounded-md bg-charcoal-50 p-2 text-charcoal-700">Cavabınız: {r.orgResponse}</p>}
              {d.caps.has("review.respond") && !r.orgResponse && r.status === "published" && (
                <ActionForm action={respondReviewAction} className="flex flex-wrap items-end gap-2">
                  {hidden}<input type="hidden" name="reviewId" value={r.id} />
                  <FormField name="response" label="İctimai cavab" className="min-w-64 flex-1"><Input maxLength={2000} /></FormField>
                  <SubmitButton size="sm" variant="outline">Cavabla</SubmitButton>
                </ActionForm>
              )}
            </li>
          ))}</ul>
        </Panel>
      )}
    </div>
  );
}
