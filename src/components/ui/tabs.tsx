"use client";
import * as React from "react";
import { Tabs as T } from "radix-ui";
import { cn } from "@/lib/utils";

export const Tabs = T.Root;

/** variant "segmented" = pill group (filters, small sets); "underline" = page-level sections */
export function TabsList({ className, variant = "segmented", ...props }: React.ComponentProps<typeof T.List> & { variant?: "segmented" | "underline" }) {
  return (
    <T.List
      data-variant={variant}
      className={cn(
        "group/tabs inline-flex items-center",
        variant === "segmented" && "max-w-full gap-0.5 overflow-x-auto rounded-md bg-muted p-1 scrollbar-none",
        variant === "underline" && "w-full gap-6 overflow-x-auto border-b scrollbar-none",
        className,
      )}
      {...props}
    />
  );
}
export function TabsTrigger({ className, ...props }: React.ComponentProps<typeof T.Trigger>) {
  return (
    <T.Trigger
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap text-sm font-semibold text-charcoal-600 transition-colors outline-none hover:text-charcoal-900 focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:opacity-50 [&_svg]:size-4",
        "group-data-[variant=segmented]/tabs:h-8 group-data-[variant=segmented]/tabs:rounded-sm group-data-[variant=segmented]/tabs:px-3 group-data-[variant=segmented]/tabs:data-[state=active]:bg-card group-data-[variant=segmented]/tabs:data-[state=active]:text-charcoal-900 group-data-[variant=segmented]/tabs:data-[state=active]:shadow-xs",
        "group-data-[variant=underline]/tabs:-mb-px group-data-[variant=underline]/tabs:border-b-2 group-data-[variant=underline]/tabs:border-transparent group-data-[variant=underline]/tabs:pb-3 group-data-[variant=underline]/tabs:data-[state=active]:border-forest-700 group-data-[variant=underline]/tabs:data-[state=active]:text-forest-800",
        className,
      )}
      {...props}
    />
  );
}
export function TabsContent({ className, ...props }: React.ComponentProps<typeof T.Content>) {
  return <T.Content className={cn("outline-none data-[state=active]:animate-in data-[state=active]:fade-in-0", className)} {...props} />;
}
