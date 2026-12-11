import Link from "next/link";
import { cn } from "@/lib/utils";

/** Server-rendered tab links (state in the URL, so every tab is linkable and works without JS). */
export function PageTabs({ tabs, active }: { tabs: { key: string; href: string; label: string }[]; active: string }) {
  return (
    <nav className="flex gap-1 overflow-x-auto border-b" aria-label="Bölmələr">
      {tabs.map((t) => (
        <Link key={t.key} href={t.href} aria-current={t.key === active ? "page" : undefined}
          className={cn("-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium",
            t.key === active ? "border-forest-700 text-navy-800" : "border-transparent text-charcoal-500 hover:text-navy-800")}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

/** Reason prompt for an irreversible action (void, reject): a disclosure with a required text field. */
export function ReasonDisclosure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <details className="group inline-block">
      <summary className="inline-flex h-8 cursor-pointer list-none items-center rounded-md border px-2.5 text-[13px] font-medium text-charcoal-700 hover:bg-accent">{label}</summary>
      <div className="mt-2 w-64 rounded-md border bg-card p-3 shadow-sm">{children}</div>
    </details>
  );
}
