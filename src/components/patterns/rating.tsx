import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

export function Rating({ value, size = "sm", showValue = true, className }: { value: number; size?: "sm" | "md"; showValue?: boolean; className?: string }) {
  const s = size === "sm" ? "size-3.5" : "size-4.5";
  return (
    <span className={cn("inline-flex items-center gap-1", className)} aria-label={`Reytinq ${value.toFixed(1)} / 5`}>
      <span className="inline-flex" aria-hidden>
        {[1, 2, 3, 4, 5].map((i) => (
          <Star key={i} className={cn(s, i <= Math.round(value) ? "fill-amber-400 text-amber-400" : "fill-ivory-300 text-ivory-300")} />
        ))}
      </span>
      {showValue && <span className="text-sm font-semibold text-charcoal-800 tabular">{value.toFixed(1).replace(".", ",")}</span>}
    </span>
  );
}
