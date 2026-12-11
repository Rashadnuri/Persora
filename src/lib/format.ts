/**
 * Formatting helpers. Money is always integer minor units (qəpik).
 * Never format money by hand: Intl handles locale grouping/decimal rules.
 */
import { format as dfFormat } from "date-fns";
import { az } from "date-fns/locale";

export type Locale = "az" | "ru" | "en";

/**
 * Separators are explicit rather than taken from Intl: Node and browsers ship different ICU data for az-AZ
 * (e.g. "26,370" vs "26.370"), which breaks SSR hydration. Values follow CLDR for each locale.
 */
const SEP: Record<Locale, { group: string; decimal: string; thousand: string; million: string }> = {
  az: { group: ".", decimal: ",", thousand: "K", million: "mln" },
  ru: { group: "\u00a0", decimal: ",", thousand: "\u00a0тыс.", million: "\u00a0млн" },
  en: { group: ",", decimal: ".", thousand: "K", million: "M" },
};

function group(intPart: string, sep: string) {
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
}

export function formatNumber(n: number, locale: Locale = "az", fractionDigits = 0) {
  const { group: g, decimal } = SEP[locale];
  const neg = n < 0;
  const [i, f] = Math.abs(n).toFixed(fractionDigits).split(".");
  return `${neg ? "−" : ""}${group(i!, g)}${f ? decimal + f : ""}`;
}

function compact(n: number, locale: Locale) {
  const s = SEP[locale];
  const abs = Math.abs(n);
  const trim = (v: number) => formatNumber(v, locale, v < 10 && v % 1 !== 0 ? 1 : 0);
  if (abs >= 1e6) return `${trim(Math.round((n / 1e6) * 10) / 10)}${s.million.startsWith("\u00a0") ? s.million : " " + s.million}`;
  if (abs >= 1e3) return `${trim(Math.round((n / 1e3) * 10) / 10 >= 10 ? Math.round(n / 1e3) : Math.round((n / 1e3) * 10) / 10)}${s.thousand}`;
  return formatNumber(n, locale);
}

export function formatMoney(minor: number, opts: { locale?: Locale; compact?: boolean; decimals?: boolean } = {}) {
  const { locale = "az", compact: isCompact = false } = opts;
  // Whole manats print without decimals; anything with qəpik always shows both digits (never round money).
  const decimals = opts.decimals ?? minor % 100 !== 0;
  const value = minor / 100;
  const n = isCompact ? compact(value, locale) : formatNumber(value, locale, decimals ? 2 : 0);
  return `${n}\u00a0₼`; // no-break space: the symbol never wraps onto its own line
}

export function formatPercent(ratio: number, locale: Locale = "az") {
  return `${formatNumber(Math.round(ratio * 100), locale)}%`;
}

/** dd.MM.yyyy and friends, Azerbaijani locale */
export function formatDate(d: Date | string, pattern = "d MMMM yyyy") {
  const date = typeof d === "string" ? new Date(d + (d.length === 10 ? "T00:00:00" : "")) : d;
  const out = dfFormat(date, pattern, { locale: az });
  // Azerbaijani writes month and weekday names in lowercase mid-sentence ("9 dekabr 2026");
  // date-fns capitalises them. Keep a leading name capitalised (e.g. "Dekabr 2026").
  return out.replace(AZ_NAME_RE, (m, offset: number) => (offset === 0 ? m : azLowerName(m)));
}

const AZ_NAME_RE = /(Yanvar|Fevral|Mart|Aprel|May|İyun|İyul|Avqust|Sentyabr|Oktyabr|Noyabr|Dekabr|Bazar ertəsi|Çərşənbə axşamı|Çərşənbə|Cümə axşamı|Cümə|Şənbə|Bazar|Yan|Fev|Mar|Apr|Avq|Sen|Okt|Noy|Dek)(?![a-zəğıöüçş])/g;
function azLowerName(s: string) {
  return s.replace(/İ/g, "i").replace(/I/g, "ı").toLowerCase();
}

export function ageLabel(months: number) {
  const y = Math.floor(months / 12);
  const m = months % 12;
  if (y === 0) return `${m} ay`;
  return m ? `${y} yaş ${m} ay` : `${y} yaş`;
}

export function ageRange(minMonths: number, maxMonths: number) {
  const a = (m: number) => (m % 12 === 0 ? `${m / 12}` : (m / 12).toFixed(1).replace(".", ","));
  return `${a(minMonths)}–${a(maxMonths)} yaş`;
}

/** Calendar date (YYYY-MM-DD) in Asia/Baku, `offsetDays` from today. Call from server code, not during client render. */
export function isoDateInBaku(offsetDays = 0, now: Date = new Date()) {
  const d = new Date(now.getTime() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baku", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
