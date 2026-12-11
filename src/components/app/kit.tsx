import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { formatMoney, isoDateInBaku } from "@/lib/format";

/** Server-safe building blocks shared by the organization app, the family portal and the admin console. */

export function Panel({ title, description, actions, children, className, bodyClassName, id }: {
  title?: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode;
  className?: string; bodyClassName?: string; id?: string;
}) {
  return (
    <section id={id} className={cn("min-w-0 rounded-lg border bg-card shadow-xs", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b px-4 py-3 sm:px-5">
          <div className="min-w-0">
            {title && <h2 className="font-display text-[15px] font-semibold text-navy-800">{title}</h2>}
            {description && <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cn("p-4 sm:p-5", bodyClassName)}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, hint, tone = "default" }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: "default" | "warning" | "danger" | "success" }) {
  return (
    <div className="rounded-lg border bg-card p-4 shadow-xs">
      <p className="text-[12px] font-medium tracking-wide text-charcoal-500 uppercase">{label}</p>
      <p className={cn("mt-1.5 font-display text-2xl font-semibold tabular",
        tone === "warning" ? "text-warning-700" : tone === "danger" ? "text-danger-700" : tone === "success" ? "text-success-700" : "text-navy-800")}>{value}</p>
      {hint && <p className="mt-1 text-[12px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function KV({ items, className }: { items: [string, React.ReactNode][]; className?: string }) {
  return (
    <dl className={cn("grid gap-x-6 gap-y-3 sm:grid-cols-2", className)}>
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-[12px] text-charcoal-500">{k}</dt>
          <dd className="mt-0.5 text-sm font-medium break-words text-charcoal-900">{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Responsive table: horizontal scroll on narrow screens, never clipped. */
export function Table({ head, children, empty, className, label }: { head: React.ReactNode[]; children: React.ReactNode; empty?: React.ReactNode; className?: string; label?: string }) {
  const rows = Array.isArray(children) ? children.filter(Boolean) : children ? [children] : [];
  return (
    // relative: keeps the sr-only header label inside the scroller (an absolute child would widen the page).
    // focusable + labelled (distinct per table) so keyboard users can scroll a wide table horizontally on small screens
    <div className={cn("relative -mx-4 overflow-x-auto focus-visible:outline-2 focus-visible:outline-ring sm:-mx-5", className)} tabIndex={0} role="region" aria-label={label ?? `Cədvəl: ${head.filter((h): h is string => typeof h === "string" && h !== "").slice(0, 3).join(", ")}`}>
      <table className="w-full min-w-[560px] text-left text-sm">
        <thead>
          <tr className="border-b text-[12px] text-charcoal-500">
            {head.map((h, i) => <th key={i} scope="col" className="px-4 py-2 font-medium first:pl-4 sm:first:pl-5 last:pr-4 sm:last:pr-5">{h === "" || h == null ? <span className="sr-only">Əməliyyat</span> : h}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y">{rows}</tbody>
      </table>
      {rows.length === 0 && empty && <div className="px-4 py-8 text-center text-sm text-muted-foreground sm:px-5">{empty}</div>}
    </div>
  );
}

export function Td({ children, className, colSpan }: { children?: React.ReactNode; className?: string; colSpan?: number }) {
  return <td colSpan={colSpan} className={cn("px-4 py-2.5 align-top first:pl-4 sm:first:pl-5 last:pr-4 sm:last:pr-5", className)}>{children}</td>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-md border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">{children}</p>;
}

type Tone = "neutral" | "success" | "warning" | "danger" | "info" | "outline" | "brand";
const STATUS: Record<string, [string, Tone]> = {
  // organizations / verification
  pending_verification: ["Yoxlamada", "warning"], active: ["Aktiv", "success"], suspended: ["Dayandırılıb", "danger"], archived: ["Arxivdə", "neutral"],
  not_submitted: ["Göndərilməyib", "outline"], submitted: ["Baxılır", "warning"], approved: ["Təsdiqlənib", "success"],
  // listings / reviews / publication
  draft: ["Qaralama", "outline"], pending_review: ["Moderasiyada", "warning"], published: ["Dərc olunub", "success"], unpublished: ["Dərcdən çıxarılıb", "neutral"],
  rejected: ["Rədd edilib", "danger"], pending: ["Gözləyir", "warning"], hidden: ["Gizlədilib", "neutral"],
  // inquiries
  new: ["Yeni", "info"], contacted: ["Əlaqə saxlanılıb", "neutral"], visit_scheduled: ["Ziyarət planlaşdırılıb", "info"], offered: ["Yer təklif edilib", "brand"],
  waitlisted: ["Gözləmə siyahısı", "warning"], enrolled: ["Qəbul edilib", "success"], closed_lost: ["Bağlanıb", "neutral"],
  // children / enrollments
  applicant: ["Namizəd", "info"], graduated: ["Məzun", "neutral"], withdrawn: ["Ayrılıb", "neutral"], paused: ["Dayandırılıb", "warning"], ended: ["Bitib", "neutral"],
  // attendance
  present: ["Gəlib", "success"], absent: ["Gəlməyib", "danger"], late: ["Gecikib", "warning"], excused: ["Üzrlü", "info"], sick: ["Xəstə", "info"],
  // finance
  issued: ["Təqdim edilib", "info"], void: ["Ləğv edilib", "neutral"], open: ["Açıq", "info"], paid: ["Ödənilib", "success"], partially_paid: ["Qismən ödənilib", "info"],
  overdue: ["Gecikmiş", "danger"], pending_confirmation: ["Təsdiq gözləyir", "warning"], confirmed: ["Təsdiqlənib", "success"], voided: ["Ləğv edilib", "neutral"],
  // members / invitations / tickets / subscriptions
  invited: ["Dəvət edilib", "info"], removed: ["Çıxarılıb", "neutral"], accepted: ["Qəbul edilib", "success"], revoked: ["Ləğv edilib", "neutral"], expired: ["Vaxtı bitib", "neutral"],
  resolved: ["Həll edilib", "success"], closed: ["Bağlanıb", "neutral"], trialing: ["Sınaq", "info"], past_due: ["Gecikib", "danger"], cancelled: ["Ləğv edilib", "neutral"],
  requested: ["Sorğu", "info"], rescheduled: ["Yeni vaxt", "info"], completed: ["Baş tutub", "success"], no_show: ["Gəlmədi", "neutral"],
};

export function Status({ value, className }: { value: string | null | undefined; className?: string }) {
  if (!value) return null;
  const [label, tone] = STATUS[value] ?? [value, "neutral" as Tone];
  return <Badge variant={tone} className={className}>{label}</Badge>;
}

export const statusText = (v: string) => STATUS[v]?.[0] ?? v;

export function Money({ minor, className }: { minor: number | null | undefined; className?: string }) {
  if (minor === null || minor === undefined) return <span className={className}>—</span>;
  return <span className={cn("tabular", className)}>{formatMoney(minor, { decimals: true })}</span>;
}

/** All dates and times are shown in Azerbaijan time regardless of server time zone. */
const TZ = "Asia/Baku";
const pad = (n: number) => String(n).padStart(2, "0");
function parts(d: Date) {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const o = Object.fromEntries(f.formatToParts(d).map((p) => [p.type, p.value]));
  return { y: o.year!, m: o.month!, d: o.day!, h: o.hour!, min: o.minute! };
}
export function fmtDate(v: Date | string | null | undefined) {
  if (!v) return "—";
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) { const [y, m, d] = v.split("-"); return `${d}.${m}.${y}`; }
  const p = parts(new Date(v));
  return `${p.d}.${p.m}.${p.y}`;
}
export function fmtDateTime(v: Date | string | null | undefined) {
  if (!v) return "—";
  const p = parts(new Date(v));
  return `${p.d}.${p.m}.${p.y} ${p.h}:${p.min}`;
}
export function fmtTime(v: Date | string | null | undefined) {
  if (!v) return "—";
  const p = parts(new Date(v));
  return `${p.h}:${p.min}`;
}
/** Today's date in Azerbaijan as YYYY-MM-DD. */
/** Today's date in Asia/Baku (YYYY-MM-DD); one implementation shared with lib/format. */
export const bakuToday = (): string => isoDateInBaku();
export const isoDate = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

export function DemoNotice({ children }: { children?: React.ReactNode }) {
  return (
    <p className="rounded-md border border-ivory-400 bg-ivory-100 px-3 py-2 text-[12px] text-charcoal-700">
      <span className="mr-1.5 font-semibold tracking-[0.08em] uppercase">Demo</span>
      {children ?? "Bu təşkilat nümayiş məqsədli DEMO qeydidir; adlar və rəqəmlər uydurmadır."}
    </p>
  );
}
