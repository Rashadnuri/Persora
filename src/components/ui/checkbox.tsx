"use client";
import * as React from "react";
import { Checkbox as C } from "radix-ui";
import { Check, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

export function Checkbox({ className, ...props }: React.ComponentProps<typeof C.Root>) {
  return (
    <C.Root
      data-slot="checkbox"
      className={cn(
        "peer size-[18px] shrink-0 cursor-pointer rounded-[5px] border border-charcoal-300 bg-card shadow-xs outline-none transition-colors hover:border-forest-500 focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:opacity-50 data-[state=checked]:border-forest-700 data-[state=checked]:bg-forest-700 data-[state=checked]:text-white data-[state=indeterminate]:border-forest-700 data-[state=indeterminate]:bg-forest-700 data-[state=indeterminate]:text-white",
        className,
      )}
      {...props}
    >
      <C.Indicator className="flex items-center justify-center">
        {props.checked === "indeterminate" ? <Minus className="size-3.5" strokeWidth={3} /> : <Check className="size-3.5" strokeWidth={3} />}
      </C.Indicator>
    </C.Root>
  );
}
