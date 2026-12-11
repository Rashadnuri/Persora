import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const badgeVariants = cva(
  "inline-flex items-center gap-1 whitespace-nowrap rounded-sm border px-2 py-0.5 text-xs font-medium [&_svg]:size-3.5 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        neutral: "border-transparent bg-charcoal-100 text-charcoal-700",
        brand: "border-transparent bg-forest-50 text-forest-700",
        sage: "border-ivory-300 bg-ivory-100 text-charcoal-700",
        amber: "border-transparent bg-amber-50 text-amber-700",
        success: "border-transparent bg-success-50 text-success-700",
        warning: "border-transparent bg-warning-50 text-warning-700",
        danger: "border-transparent bg-danger-50 text-danger-700",
        info: "border-transparent bg-info-50 text-info-700",
        outline: "border-border bg-card text-charcoal-700",
        demo: "border-ivory-400 bg-white/95 text-charcoal-600 uppercase tracking-[0.08em] text-[10px]",
      },
    },
    defaultVariants: { variant: "neutral" },
  },
);

export function Badge({ className, variant, ...props }: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />;
}
