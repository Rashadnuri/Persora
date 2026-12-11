import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  eyebrow?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0 space-y-1">
        {eyebrow && <div className="text-xs font-semibold tracking-wide text-charcoal-500 uppercase">{eyebrow}</div>}
        <h1 className="font-display text-[22px] leading-8 font-semibold tracking-[-0.015em] text-navy-800 sm:text-2xl">{title}</h1>
        {description && <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  align = "left",
  action,
  className,
}: {
  eyebrow?: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  align?: "left" | "center";
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-4 md:flex-row md:items-end md:justify-between", align === "center" && "items-center text-center md:flex-col md:items-center", className)}>
      <div className={cn("max-w-2xl space-y-4", align === "center" && "mx-auto")}>
        {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
        <h2 className="font-display text-[28px] leading-[1.12] font-semibold tracking-[-0.028em] text-navy-800 md:text-[36px]">{title}</h2>
        {description && <p className="max-w-xl text-[16px] leading-relaxed text-charcoal-500">{description}</p>}
      </div>
      {action}
    </div>
  );
}

/** Section kicker: hairline rule + tracked caps. The single eyebrow style across Presora. */
export function Eyebrow({ children, inverted = false, accent = false, as: Tag = "p", className }: { children: React.ReactNode; inverted?: boolean; accent?: boolean; as?: "p" | "div" | "span"; className?: string }) {
  return (
    <Tag className={cn("flex items-center gap-3 text-[12px] font-medium tracking-[0.14em] uppercase", inverted ? "text-navy-200" : "text-charcoal-500", className)}>
      <span className={cn("h-px w-6", accent ? "bg-amber-500" : inverted ? "bg-navy-400" : "bg-charcoal-300")} aria-hidden />
      {children}
    </Tag>
  );
}
