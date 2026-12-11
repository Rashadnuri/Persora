import * as React from "react";
import { cn } from "@/lib/utils";

export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex min-h-24 w-full rounded-md border border-input bg-card px-3 py-2.5 text-sm shadow-xs outline-none transition-[border-color,box-shadow] placeholder:text-charcoal-400 hover:border-charcoal-300 focus-visible:border-forest-500 focus-visible:ring-[3px] focus-visible:ring-ring/20 disabled:opacity-50 aria-invalid:border-danger-600",
        className,
      )}
      {...props}
    />
  );
}
