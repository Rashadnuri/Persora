import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** Label + control + hint/error, with ids wired for screen readers. */
export function Field({ id, label, error, hint, children, className, optional }: { id: string; label: string; error?: string; hint?: string; children: React.ReactNode; className?: string; optional?: boolean }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={id}>
        {label}
        {optional && <span className="ml-1 font-normal text-charcoal-500">(istəyə bağlı)</span>}
      </Label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-danger-600">{error}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-charcoal-500">{hint}</p>
      ) : null}
    </div>
  );
}
