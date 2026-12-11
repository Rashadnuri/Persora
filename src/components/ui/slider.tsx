"use client";
import * as React from "react";
import { Slider as S } from "radix-ui";
import { cn } from "@/lib/utils";

export function Slider({ className, value, defaultValue, thumbLabels, ...props }: React.ComponentProps<typeof S.Root> & { thumbLabels?: string[] }) {
  const values = value ?? defaultValue ?? [0];
  return (
    <S.Root
      value={value}
      defaultValue={defaultValue}
      className={cn("relative flex w-full touch-none items-center select-none py-2 data-[disabled]:opacity-50", className)}
      {...props}
    >
      <S.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-ivory-300">
        <S.Range className="absolute h-full bg-forest-600" />
      </S.Track>
      {values.map((_, i) => (
        <S.Thumb
          key={i}
          aria-label={thumbLabels?.[i]}
          className="block size-5 cursor-grab rounded-full border-2 border-forest-700 bg-white shadow-sm transition-[box-shadow] outline-none hover:ring-4 hover:ring-forest-700/10 focus-visible:ring-4 focus-visible:ring-forest-700/20 active:cursor-grabbing"
        />
      ))}
    </S.Root>
  );
}
