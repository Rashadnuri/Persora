import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BadgeCheck, ChevronLeft, Clock, Mail, MapPin, Phone, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { AvailabilityPill, LANG_LABEL, priceLabel } from "@/components/marketplace/listing-card";
import { ListingInquiry, ReviewForm } from "@/components/marketplace/listing-actions";
import { ageRange, formatMoney, isoDateInBaku } from "@/lib/format";
import { fmtDate } from "@/components/app/kit";
import { getViewerContext } from "@/server/auth/viewer";
import { isMarketplaceDemo, loadListing } from "@/server/queries/marketplace-source";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const l = await loadListing(slug);
  return l ? { title: l.name, description: l.headline || undefined } : { title: "Bağça tapılmadı" };
}

const PERIOD: Record<string, string> = { monthly: "aylıq", quarterly: "rüblük", termly: "semestr", annual: "illik", one_time: "birdəfəlik", custom: "" };

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 border-b py-8 last:border-b-0">
      <h2 className="mb-4 font-display text-[20px] font-semibold tracking-tight text-navy-800">{title}</h2>
      {children}
    </section>
  );
}

function hours(v: unknown): string | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.text === "string") return o.text;
  if (typeof o.open === "string" && typeof o.close === "string") return `${o.open}–${o.close}`;
  return null;
}

export default async function ListingPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{1,120}$/.test(slug)) notFound();
  const [l, ctx] = await Promise.all([loadListing(slug), getViewerContext().catch(() => null)]);
  if (!l) notFound();
  const place = [l.district, l.city].filter(Boolean).join(", ");
  const enrolledHere = !!ctx?.guardianships.some((g) => g.organizationId === l.organizationId);
  const open = hours(l.branch?.openingHours);

  return (
    <div className="container-page py-6 md:py-10">
      <Link href="/bagcalar" className="inline-flex min-h-6 items-center gap-1 text-[13px] font-medium text-charcoal-600 hover:text-navy-800">
        <ChevronLeft className="size-4" aria-hidden /> Bütün bağçalar
      </Link>
      <header className="mt-4 flex flex-col gap-4 border-b pb-6 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {l.isDemo && <Badge variant="demo">Demo</Badge>}
            {!l.isDemo && <Badge variant="brand"><BadgeCheck aria-hidden /> Platforma tərəfindən yoxlanılıb</Badge>}
          </div>
          <h1 className="mt-3 font-display text-[30px] leading-tight font-semibold tracking-[-0.03em] text-navy-800 md:text-[38px]">{l.name}</h1>
          {l.headline && <p className="mt-2 max-w-2xl text-[16px] text-charcoal-600">{l.headline}</p>}
          <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-charcoal-600">
            {place && <span className="inline-flex items-center gap-1"><MapPin className="size-4" aria-hidden />{place}</span>}
            {l.ratingCount > 0 && l.ratingAvg !== null
              ? <span className="inline-flex items-center gap-1"><Star className="size-4 fill-amber-400 text-amber-500" aria-hidden />{l.ratingAvg.toFixed(1).replace(".", ",")} · {l.ratingCount} rəy</span>
              : <span>Hələ rəy yoxdur</span>}
            <AvailabilityPill value={l.availability} />
          </p>
        </div>
        <div className="shrink-0 text-left md:text-right">
          <p className="font-display text-[22px] font-semibold text-navy-800 tabular">{priceLabel(l.priceFromMinor, l.priceToMinor)}</p>
          {l.pricePeriod && l.priceFromMinor !== null && <p className="text-[13px] text-charcoal-500">{PERIOD[l.pricePeriod] ?? ""} ödəniş</p>}
        </div>
      </header>

      <nav aria-label="Profil bölmələri" className="sticky top-16 z-10 -mx-4 overflow-x-auto border-b bg-background/95 px-4 backdrop-blur">
        <ul className="flex gap-5 py-3 text-[13px] font-medium whitespace-nowrap text-charcoal-600">
          {[["haqqinda", "Ümumi baxış"], ["proqramlar", "Proqramlar"], ["muellimler", "Müəllimlər"], ["qiymetler", "Qiymətlər"], ["rejim", "Rejim"], ["reyler", "Rəylər"], ["unvan", "Ünvan"]].map(([id, t]) => (
            <li key={id}><a href={`#${id}`} className="hover:text-navy-800">{t}</a></li>
          ))}
        </ul>
      </nav>

      <div className="grid gap-10 lg:grid-cols-[1fr_360px]">
        <div className="min-w-0">
          <Section id="haqqinda" title="Ümumi baxış">
            {l.description ? <p className="max-w-prose text-[15px] leading-relaxed whitespace-pre-line text-charcoal-700">{l.description}</p> : <p className="text-sm text-charcoal-500">Bağça hələ təsvir əlavə etməyib.</p>}
            <dl className="mt-6 grid gap-4 sm:grid-cols-2">
              <div><dt className="text-[12px] text-charcoal-500">Yaş</dt><dd className="font-medium">{l.ageMinMonths !== null && l.ageMaxMonths !== null ? ageRange(l.ageMinMonths, l.ageMaxMonths) : "—"}</dd></div>
              <div><dt className="text-[12px] text-charcoal-500">Tədris dili</dt><dd className="font-medium">{l.languages.map((x) => LANG_LABEL[x] ?? x).join(", ") || "—"}</dd></div>
              <div><dt className="text-[12px] text-charcoal-500">Yanaşma</dt><dd className="font-medium">{l.approaches.join(", ") || "—"}</dd></div>
              <div><dt className="text-[12px] text-charcoal-500">Xidmətlər</dt><dd className="font-medium">{l.services.join(", ") || "—"}</dd></div>
            </dl>
            {l.facilities.length > 0 && (
              <ul className="mt-6 flex flex-wrap gap-2">{l.facilities.map((f) => <li key={f}><Badge variant="sage">{f}</Badge></li>)}</ul>
            )}
          </Section>

          <Section id="proqramlar" title="Proqramlar">
            {l.programs.length === 0 ? <p className="text-sm text-charcoal-500">Proqramlar əlavə edilməyib.</p> : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {l.programs.map((p) => (
                  <li key={p.id} className="rounded-lg border p-4">
                    <h3 className="font-display font-semibold text-navy-800">{p.title}</h3>
                    <p className="mt-1 text-[13px] text-charcoal-500">
                      {p.ageMinMonths !== null && p.ageMaxMonths !== null ? ageRange(p.ageMinMonths, p.ageMaxMonths) : ""}
                      {p.priceMinor !== null && ` · ${formatMoney(p.priceMinor)}`}
                    </p>
                    {p.description && <p className="mt-2 text-sm text-charcoal-700">{p.description}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section id="muellimler" title="Müəllimlər">
            {l.teachers.length === 0 ? <p className="text-sm text-charcoal-500">Müəllimlər ictimai profil üçün razılıq verməyib və ya hələ əlavə edilməyib.</p> : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {l.teachers.map((t) => (
                  <li key={t.id} className="rounded-lg border p-4">
                    <h3 className="font-display font-semibold text-navy-800">{t.fullName}</h3>
                    {t.position && <p className="text-[13px] text-charcoal-500">{t.position}</p>}
                    {t.bio && <p className="mt-2 text-sm text-charcoal-700">{t.bio}</p>}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-[12px] text-charcoal-500">Yalnız ictimai profil üçün razılıq vermiş müəllimlər göstərilir.</p>
          </Section>

          <Section id="qiymetler" title="Qiymətlər">
            <p className="text-[15px]"><span className="font-semibold text-navy-800 tabular">{priceLabel(l.priceFromMinor, l.priceToMinor)}</span>{l.pricePeriod && l.priceFromMinor !== null && <span className="text-charcoal-500"> · {PERIOD[l.pricePeriod]}</span>}</p>
            {l.priceIncludes.length > 0 && <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-charcoal-700">{l.priceIncludes.map((x) => <li key={x}>{x}</li>)}</ul>}
            <p className="mt-3 text-[12px] text-charcoal-500">Ödəniş birbaşa bağçaya edilir; platforma pul qəbul etmir.</p>
          </Section>

          <Section id="rejim" title="Gündəlik rejim">
            {l.dailySchedule.length === 0 ? <p className="text-sm text-charcoal-500">Rejim əlavə edilməyib.</p> : (
              <ol className="space-y-2">{l.dailySchedule.map((s, i) => (
                <li key={i} className="flex gap-4 text-sm"><span className="w-14 shrink-0 font-medium text-navy-800 tabular">{s.time}</span><span className="text-charcoal-700">{s.title}</span></li>
              ))}</ol>
            )}
          </Section>

          <Section id="reyler" title="Rəylər">
            {l.reviews.length === 0 ? <p className="text-sm text-charcoal-500">Hələ dərc olunmuş rəy yoxdur.</p> : (
              <ul className="space-y-4">
                {l.reviews.map((r) => (
                  <li key={r.id} className="rounded-lg border p-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="inline-flex items-center gap-1 text-sm font-semibold" aria-label={`${r.rating} / 5`}>
                        {Array.from({ length: 5 }, (_, i) => <Star key={i} className={i < r.rating ? "size-4 fill-amber-400 text-amber-500" : "size-4 text-charcoal-300"} aria-hidden />)}
                      </span>
                      <span className="text-[12px] text-charcoal-500">Təsdiqlənmiş ailə · {fmtDate(r.createdAt)}</span>
                    </div>
                    <p className="mt-2 text-sm whitespace-pre-line text-charcoal-700">{r.body}</p>
                    {r.orgResponse && <p className="mt-3 border-l-2 border-forest-600 pl-3 text-sm text-charcoal-600"><span className="font-semibold">Bağçanın cavabı:</span> {r.orgResponse}</p>}
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-6">
              {enrolledHere ? <ReviewForm listingId={l.id} slug={l.slug} /> : (
                <p className="text-[13px] text-charcoal-500">Rəyləri yalnız bu bağçada uşağı qeydiyyatda olan ailələr yaza bilər.</p>
              )}
            </div>
          </Section>

          <Section id="unvan" title="Ünvan və əlaqə">
            {l.branch ? (
              <ul className="space-y-2 text-sm text-charcoal-700">
                <li className="flex gap-2"><MapPin className="size-4 shrink-0 text-charcoal-500" aria-hidden />{[l.branch.name, l.branch.addressLine, place].filter(Boolean).join(", ")}</li>
                {(l.contactPhone ?? l.branch.phone) && <li className="flex gap-2"><Phone className="size-4 shrink-0 text-charcoal-500" aria-hidden /><a className="hover:underline" href={`tel:${(l.contactPhone ?? l.branch.phone)!.replace(/\s/g, "")}`}>{l.contactPhone ?? l.branch.phone}</a></li>}
                {(l.contactEmail ?? l.branch.email) && <li className="flex gap-2"><Mail className="size-4 shrink-0 text-charcoal-500" aria-hidden /><a className="hover:underline" href={`mailto:${l.contactEmail ?? l.branch.email}`}>{l.contactEmail ?? l.branch.email}</a></li>}
                {open && <li className="flex gap-2"><Clock className="size-4 shrink-0 text-charcoal-500" aria-hidden />{open}</li>}
              </ul>
            ) : <p className="text-sm text-charcoal-500">Ünvan göstərilməyib.</p>}
          </Section>
        </div>
        <aside className="lg:pt-8">
          <div className="lg:sticky lg:top-32">
            {isMarketplaceDemo() ? (
              <div className="rounded-lg border bg-card p-5">
                <h2 className="font-display text-[15px] font-semibold text-navy-800">Müraciət</h2>
                <p className="mt-2 text-sm text-charcoal-600">Bu nümayiş profilidir. Müraciət və baxış sorğusu forması server bazaya qoşulandan sonra işləyəcək.</p>
              </div>
            ) : (
              <ListingInquiry listingId={l.id} slug={l.slug} signedIn={!!ctx} defaultName={ctx?.user.fullName} defaultEmail={ctx?.user.email} minDate={isoDateInBaku(1)} />
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
