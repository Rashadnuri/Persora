import type { Metadata } from "next";
import Link from "next/link";
import { SearchX, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/patterns/empty-state";
import { ListingCard } from "@/components/marketplace/listing-card";
import { AutoSubmitSelect } from "@/components/marketplace/auto-submit";
import { publicDb } from "@/server/auth/viewer";
import { getReference, searchListings, type SearchFilters } from "@/server/queries/marketplace";

export const metadata: Metadata = { title: "Bağça axtarışı" };
export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] ?? "" : v ?? "");
const many = (v: string | string[] | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : [v]).filter(Boolean).slice(0, 20);
const num = (v: string) => (/^\d{1,6}$/.test(v) ? Number(v) : null);
const SORTS = [
  ["relevance", "Uyğunluq"], ["rating", "Reytinq"], ["price_asc", "Qiymət: artan"], ["price_desc", "Qiymət: azalan"], ["newest", "Ən yeni"],
] as const;

function parseSearch(sp: SP): SearchFilters {
  const sort = one(sp.sort);
  const age = num(one(sp.age));
  return {
    q: one(sp.q).slice(0, 100),
    city: one(sp.city).slice(0, 40),
    district: one(sp.district).slice(0, 40),
    ageMonths: age !== null && age <= 7 ? age * 12 : null,
    minPrice: num(one(sp.min)),
    maxPrice: num(one(sp.max)),
    approach: many(sp.approach),
    lang: many(sp.lang),
    service: many(sp.service),
    available: one(sp.available) === "1",
    sort: (SORTS.some(([k]) => k === sort) ? sort : "relevance") as SearchFilters["sort"],
    page: Math.min(500, num(one(sp.page)) ?? 1) || 1,
  };
}

function pageHref(sp: SP, page: number) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (k !== "page") for (const x of many(v)) p.append(k, x);
  if (page > 1) p.set("page", String(page));
  const qs = p.toString();
  return qs ? `/bagcalar?${qs}` : "/bagcalar";
}

function Check({ name, value, label, checked }: { name: string; value: string; label: string; checked: boolean }) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5 text-[14px] text-charcoal-700">
      <input type="checkbox" name={name} value={value} defaultChecked={checked} className="size-4 rounded border-input accent-forest-700" />
      {label}
    </label>
  );
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const f = parseSearch(sp);
  const { ref, result } = await publicDb(async (tx) => ({ ref: await getReference(tx), result: await searchListings(tx, f) }));
  const city = ref.cities.find((c) => c.slug === f.city);
  const active = [f.q, f.city, f.district, f.ageMonths, f.minPrice, f.maxPrice, f.available || null, ...f.approach, ...f.lang, ...f.service].filter((x) => x !== null && x !== "").length;

  const filters = (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <label htmlFor="q" className="text-sm font-semibold text-charcoal-900">Axtarış</label>
        <Input id="q" name="q" defaultValue={f.q} placeholder="Bağçanın adı və ya açar söz" />
      </div>
      <div className="space-y-2">
        <p className="text-sm font-semibold text-charcoal-900">Yer</p>
        <select name="city" defaultValue={f.city} aria-label="Şəhər" className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm">
          <option value="">Bütün şəhərlər</option>
          {ref.cities.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
        </select>
        <select name="district" defaultValue={f.district} aria-label="Rayon" className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm">
          <option value="">Bütün rayonlar</option>
          {ref.cities.filter((c) => !city || c.id === city.id).map((c) => {
            const ds = ref.districts.filter((d) => d.cityId === c.id);
            return ds.length ? <optgroup key={c.slug} label={c.name}>{ds.map((d) => <option key={`${c.slug}-${d.slug}`} value={d.slug}>{d.name}</option>)}</optgroup> : null;
          })}
        </select>
      </div>
      <div className="space-y-1.5">
        <label htmlFor="age" className="text-sm font-semibold text-charcoal-900">Uşağın yaşı</label>
        <select id="age" name="age" defaultValue={f.ageMonths !== null ? String(f.ageMonths / 12) : ""} className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm">
          <option value="">İstənilən</option>
          {[1, 2, 3, 4, 5, 6].map((y) => <option key={y} value={y}>{y} yaş</option>)}
        </select>
      </div>
      <fieldset className="space-y-1.5">
        <legend className="text-sm font-semibold text-charcoal-900">Aylıq qiymət (₼)</legend>
        <div className="flex items-center gap-2">
          <Input name="min" inputMode="numeric" pattern="[0-9]*" defaultValue={f.minPrice ?? ""} placeholder="min" aria-label="Minimum qiymət" />
          <span aria-hidden>–</span>
          <Input name="max" inputMode="numeric" pattern="[0-9]*" defaultValue={f.maxPrice ?? ""} placeholder="max" aria-label="Maksimum qiymət" />
        </div>
      </fieldset>
      <fieldset className="space-y-2.5">
        <legend className="mb-1 text-sm font-semibold text-charcoal-900">Tədris dili</legend>
        {ref.languages.map((l) => <Check key={l.code} name="lang" value={l.code} label={l.name} checked={f.lang.includes(l.code)} />)}
      </fieldset>
      <fieldset className="space-y-2.5">
        <legend className="mb-1 text-sm font-semibold text-charcoal-900">Yanaşma</legend>
        {ref.approaches.map((a) => <Check key={a.slug} name="approach" value={a.slug} label={a.name} checked={f.approach.includes(a.slug)} />)}
      </fieldset>
      <fieldset className="space-y-2.5">
        <legend className="mb-1 text-sm font-semibold text-charcoal-900">Xidmətlər</legend>
        {ref.services.map((s) => <Check key={s.slug} name="service" value={s.slug} label={s.name} checked={f.service.includes(s.slug)} />)}
      </fieldset>
      <Check name="available" value="1" label="Yalnız boş yeri olanlar" checked={f.available} />
      <div className="flex gap-2">
        <Button type="submit" className="flex-1">Tətbiq et</Button>
        {active > 0 && <Button asChild variant="ghost"><Link href="/bagcalar">Sıfırla</Link></Button>}
      </div>
    </div>
  );

  return (
    <div className="container-page py-8 md:py-12">
      <h1 className="font-display text-[28px] font-semibold tracking-[-0.025em] text-navy-800 md:text-[34px]">Bağçalar</h1>
      <p className="mt-1 text-sm text-charcoal-500">Yalnız platforma tərəfindən yoxlanılmış və aktiv bağçaların dərc olunmuş profilləri göstərilir.</p>
      <form method="get" action="/bagcalar" className="mt-8 grid gap-8 lg:grid-cols-[280px_1fr]" role="search" aria-label="Bağça axtarışı">
        <aside>
          {/* one set of fields for every viewport (a hidden duplicate would still be submitted) */}
          <input type="checkbox" id="filters-toggle" aria-label="Filtrləri göstər" className="peer sr-only lg:hidden" />
          <label htmlFor="filters-toggle" className="flex cursor-pointer items-center gap-2 rounded-lg border bg-card p-4 text-sm font-semibold peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/35 lg:hidden">
            <SlidersHorizontal className="size-4" aria-hidden /> Filtrlər {active > 0 && <span className="rounded-full bg-navy-800 px-2 text-[11px] text-white">{active}</span>}
          </label>
          <div className="mt-3 hidden rounded-lg border bg-card p-4 peer-checked:block lg:mt-0 lg:block lg:border-0 lg:bg-transparent lg:p-0">{filters}</div>
        </aside>
        <section aria-live="polite" aria-busy="false">
          <h2 className="sr-only">Nəticələr</h2>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-charcoal-600"><span className="font-semibold text-charcoal-900 tabular">{result.total}</span> bağça tapıldı</p>
            <label className="flex items-center gap-2 text-sm text-charcoal-600">
              Sıralama
              <AutoSubmitSelect name="sort" defaultValue={f.sort} options={SORTS.map(([v, l]) => ({ value: v, label: l }))} />
            </label>
          </div>
          {result.items.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="Uyğun bağça tapılmadı"
              description="Filtrləri azaldın və ya başqa açar söz yoxlayın."
              action={<Button asChild variant="outline"><Link href="/bagcalar">Bütün bağçalar</Link></Button>}
            />
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {result.items.map((k) => <ListingCard key={k.id} k={k} />)}
            </div>
          )}
          {result.pages > 1 && (
            <nav aria-label="Səhifələr" className="mt-8 flex items-center justify-center gap-2">
              {result.page > 1 && <Button asChild variant="outline" size="sm"><Link href={pageHref(sp, result.page - 1)}>Əvvəlki</Link></Button>}
              <span className="px-2 text-sm text-charcoal-600 tabular">{result.page} / {result.pages}</span>
              {result.page < result.pages && <Button asChild variant="outline" size="sm"><Link href={pageHref(sp, result.page + 1)}>Növbəti</Link></Button>}
            </nav>
          )}
        </section>
      </form>
    </div>
  );
}
