"use client";
import * as React from "react";
import { Accordion as A } from "radix-ui";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export const Accordion = A.Root;
export function AccordionItem({ className, ...props }: React.ComponentProps<typeof A.Item>) {
  return <A.Item className={cn("border-b last:border-b-0", className)} {...props} />;
}
export function AccordionTrigger({ className, children, ...props }: React.ComponentProps<typeof A.Trigger>) {
  return (
    <A.Header className="flex">
      <A.Trigger
        className={cn(
          "flex flex-1 cursor-pointer items-center justify-between gap-4 py-5 text-left font-display text-[15px] font-semibold text-charcoal-900 transition-colors outline-none hover:text-forest-700 focus-visible:ring-[3px] focus-visible:ring-ring/30 [&[data-state=open]>svg]:rotate-180",
          className,
        )}
        {...props}
      >
        {children}
        <ChevronDown className="size-4 shrink-0 text-charcoal-400 transition-transform duration-200" />
      </A.Trigger>
    </A.Header>
  );
}
export function AccordionContent({ className, children, ...props }: React.ComponentProps<typeof A.Content>) {
  return (
    <A.Content className="overflow-hidden text-sm data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down" {...props}>
      <div className={cn("pb-5 leading-relaxed text-charcoal-600", className)}>{children}</div>
    </A.Content>
  );
}
