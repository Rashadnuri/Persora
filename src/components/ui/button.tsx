import * as React from "react";
import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-semibold transition-[color,background-color,border-color,box-shadow,transform] duration-150 ease-out outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35 disabled:pointer-events-none disabled:opacity-50 active:translate-y-px [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 cursor-pointer",
  {
    variants: {
      variant: {
        primary: "bg-primary text-primary-foreground shadow-xs hover:bg-navy-700",
        secondary: "bg-secondary text-secondary-foreground hover:bg-ivory-300",
        outline: "border border-input bg-card text-foreground shadow-xs hover:bg-ivory-50 hover:border-charcoal-300",
        ghost: "text-foreground hover:bg-accent",
        accent: "bg-amber-500 text-navy-900 shadow-xs hover:bg-amber-400",
        destructive: "bg-danger-600 text-white shadow-xs hover:bg-danger-700",
        link: "h-auto px-0 text-forest-700 underline-offset-4 hover:underline",
        inverse: "bg-white text-navy-800 hover:bg-ivory-100",
      },
      size: {
        sm: "h-8 px-3 text-[13px] rounded-sm",
        md: "h-10 px-4",
        lg: "h-11 px-5 text-[15px]",
        icon: "size-10",
        "icon-sm": "size-8 rounded-sm",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps extends React.ComponentProps<"button">, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild = false, type, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      data-slot="button"
      type={asChild ? undefined : (type ?? "button")}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}
