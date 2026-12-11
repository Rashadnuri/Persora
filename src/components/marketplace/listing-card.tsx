import Link from "next/link";
import { ArrowUpRight, BadgeCheck, MapPin, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ageRange, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Availability, ListingCard as Card } from "@/server/queries/marketplace";

const AVAIL: Record<Availability, { label: string; dot: string }> = {
  available: { label: "Yer var", dot: "bg-success-600" },
  limited: { label: "Az yer qalıb", dot: "bg-warning-600" },
  waitlist: { label: "Gözləmə siyahısı", dot: "bg-charcoal-400" },
  not_stated: { label: "Yer vəziyyəti göstərilməyib", dot: "bg-charcoal-300" },
};

export function AvailabilityPill({ value, className }: { value: Availability; className?: string }) {
  const m = AVAIL[value];
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-[12px] font-medium text-charcoal-700", className)}>
      <span className={cn("size-1.5 rounded-full", m.dot)} aria-hidden />
      {m.label}
    </span>
  );
}

export const LANG_LABEL: Record<string, string> = { az: "AZ", ru: "RU", en: "EN", tr: "TR" };

export function priceLabel(from: number | null, to: number | null) {
  if (from === null) return "Qiymət göstərilməyib";
  return to && to !== from ? `${formatMoney(from)} – ${formatMoney(to)}` : formatMoney(from);
}

/** Card for one public listing. Every field comes from the published listing record. */
export function ListingCard({ k }: { k: Card }) {
  const place = [k.district, k.city].filter(Boolean).join(", ");
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-lg border bg-card transition-[box-shadow,border-color] duration-300 hover:border-ivory-400 hover:shadow-md">
      <div className="relative flex aspect-[16/9] items-end bg-navy-800 p-5 text-white">
        <div className="relative min-w-0">
          <p className="text-[11px] font-medium tracking-[0.12em] text-navy-200 uppercase">{k.approaches[0] ?? "Bağça"}</p>
          <p className="mt-1 line-clamp-2 font-display text-[15px] leading-snug text-navy-50">{k.headline || place}</p>
        </div>
        {k.isDemo && <Badge variant="demo" className="absolute top-3 left-3">Demo</Badge>}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <h3 className="font-display text-[18px] leading-snug font-semibold tracking-[-0.015em] text-navy-800">
          <Link href={`/bagcalar/${k.slug}`} className="outline-none after:absolute after:inset-0 after:content-[''] focus-visible:underline">{k.name}</Link>
        </h3>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-charcoal-500">
          {place && <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" aria-hidden /> {place}</span>}
          {!k.isDemo && (
            <span className="inline-flex items-center gap-1 text-forest-700" title="Təşkilat platforma tərəfindən yoxlanılıb">
              <BadgeCheck className="size-3.5" aria-hidden /> Yoxlanılıb
            </span>
          )}
          {k.ratingCount > 0 && k.ratingAvg !== null && (
            <span className="inline-flex items-center gap-1"><Star className="size-3.5 fill-amber-400 text-amber-500" aria-hidden />{k.ratingAvg.toFixed(1).replace(".", ",")} ({k.ratingCount})</span>
          )}
        </p>
        <dl className="mt-5 grid grid-cols-2 gap-3 border-t pt-4">
          <div className="min-w-0">
            <dt className="text-[11px] tracking-wide text-charcoal-500 uppercase">Yaş</dt>
            <dd className="mt-0.5 truncate text-[13px] font-medium text-charcoal-900">
              {k.ageMinMonths !== null && k.ageMaxMonths !== null ? ageRange(k.ageMinMonths, k.ageMaxMonths) : "—"}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-[11px] tracking-wide text-charcoal-500 uppercase">Dil</dt>
            <dd className="mt-0.5 truncate text-[13px] font-medium text-charcoal-900">{k.languages.length ? k.languages.map((l) => LANG_LABEL[l] ?? l).join(" · ") : "—"}</dd>
          </div>
        </dl>
        <div className="mt-auto flex items-end justify-between gap-3 pt-5">
          <div>
            <p className="font-display text-[16px] font-semibold text-navy-800 tabular">{priceLabel(k.priceFromMinor, k.priceToMinor)}</p>
            <AvailabilityPill value={k.availability} className="mt-1" />
          </div>
          <span className="inline-flex items-center gap-1 text-[13px] font-medium text-navy-800 group-hover:text-forest-700">
            Ətraflı <ArrowUpRight className="size-4" aria-hidden />
          </span>
        </div>
      </div>
    </article>
  );
}
