import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** KPI tile: value + definition + delta + link to the underlying list. No dead KPIs. */
export function StatCard({
  label,
  value,
  hint,
  delta,
  deltaTone = "neutral",
  href,
  onClick,
  icon: Icon,
  children,
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  delta?: string;
  deltaTone?: "up" | "down" | "neutral";
  href?: string;
  onClick?: () => void;
  icon?: React.ComponentType<{ className?: string }>;
  children?: React.ReactNode;
  className?: string;
}) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-charcoal-600">
          {Icon && <Icon className="size-4 shrink-0 text-charcoal-400" />}
          <span className="truncate">{label}</span>
        </span>
        {(href || onClick) && <ChevronRight className="size-4 shrink-0 text-charcoal-300 opacity-0 transition-[opacity,transform] group-hover:translate-x-0.5 group-hover:opacity-100 group-focus-visible:opacity-100" />}
      </div>
      <div className="mt-3 flex items-baseline gap-2">
        <span className="font-display text-[28px] leading-none font-semibold tracking-[-0.02em] text-navy-800 tabular">{value}</span>
        {delta && (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 text-xs font-semibold",
              deltaTone === "up" && "text-success-600",
              deltaTone === "down" && "text-danger-600",
              deltaTone === "neutral" && "text-charcoal-500",
            )}
          >
            {deltaTone === "up" && <ArrowUpRight className="size-3.5" />}
            {deltaTone === "down" && <ArrowDownRight className="size-3.5" />}
            {delta}
          </span>
        )}
      </div>
      {hint && <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p>}
      {children}
    </>
  );
  const cls = cn("group flex flex-col justify-start rounded-lg border bg-card p-4 text-left transition-[border-color,box-shadow] sm:p-5", (href || onClick) && "hover:border-charcoal-200 hover:shadow-sm", onClick && "w-full cursor-pointer", className);
  if (onClick) return <button type="button" onClick={onClick} className={cls}>{body}</button>;
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
