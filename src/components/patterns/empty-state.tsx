import { cn } from "@/lib/utils";

/** Variants: first-use (primary action), filtered (clear filters), permission (who can grant). */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  secondaryAction,
  className,
  compact = false,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  secondaryAction?: React.ReactNode;
  className?: string;
  compact?: boolean;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center text-center", compact ? "px-4 py-10" : "px-6 py-16", className)}>
      <div className="relative mb-5">
        <div className="absolute inset-0 -m-3 rounded-full bg-sage-100/70" aria-hidden />
        <div className="relative flex size-12 items-center justify-center rounded-full border border-sage-200 bg-card shadow-xs">
          <Icon className="size-5 text-forest-600" />
        </div>
      </div>
      <h3 className="font-display text-base font-semibold text-charcoal-900">{title}</h3>
      {description && <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">{description}</p>}
      {(action || secondaryAction) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {action}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}
