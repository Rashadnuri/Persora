"use client";
import * as React from "react";
import { RadioGroup as R } from "radix-ui";
import { cn } from "@/lib/utils";

export function RadioGroup({ className, ...props }: React.ComponentProps<typeof R.Root>) {
  return <R.Root className={cn("grid gap-2.5", className)} {...props} />;
}
export function RadioGroupItem({ className, ...props }: React.ComponentProps<typeof R.Item>) {
  return (
    <R.Item
      className={cn(
        "aspect-square size-[18px] shrink-0 cursor-pointer rounded-full border border-charcoal-300 bg-card shadow-xs outline-none hover:border-forest-500 focus-visible:ring-[3px] focus-visible:ring-ring/30 data-[state=checked]:border-forest-700",
        className,
      )}
      {...props}
    >
      <R.Indicator className="flex items-center justify-center">
        <span className="size-2.5 rounded-full bg-forest-700" />
      </R.Indicator>
    </R.Item>
  );
}
