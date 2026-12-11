"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function Pagination({
  page,
  pageCount,
  onPageChange,
  total,
  pageSize,
  className,
}: {
  page: number;
  pageCount: number;
  onPageChange: (p: number) => void;
  total: number;
  pageSize: number;
  className?: string;
}) {
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const pages = Array.from({ length: pageCount }, (_, i) => i + 1).filter((p) => p === 1 || p === pageCount || Math.abs(p - page) <= 1);
  return (
    <nav aria-label="Səhifələmə" className={cn("flex flex-col items-center justify-between gap-3 sm:flex-row", className)}>
      <p className="text-[13px] text-muted-foreground tabular">
        {total} nəticədən <span className="font-semibold text-charcoal-800">{from}–{to}</span>
      </p>
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="icon-sm" onClick={() => onPageChange(page - 1)} disabled={page <= 1} aria-label="Əvvəlki səhifə">
          <ChevronLeft />
        </Button>
        {pages.map((p, i) => (
          <span key={p} className="flex items-center">
            {i > 0 && pages[i - 1]! < p - 1 && <span className="px-1 text-charcoal-500" aria-hidden>…</span>}
            <button
              type="button"
              onClick={() => onPageChange(p)}
              aria-current={p === page ? "page" : undefined}
              className={cn(
                "h-8 min-w-8 cursor-pointer rounded-sm px-2 text-[13px] font-semibold tabular transition-colors",
                p === page ? "bg-navy-800 text-white" : "text-charcoal-600 hover:bg-accent",
              )}
            >
              {p}
            </button>
          </span>
        ))}
        <Button variant="ghost" size="icon-sm" onClick={() => onPageChange(page + 1)} disabled={page >= pageCount} aria-label="Növbəti səhifə">
          <ChevronRight />
        </Button>
      </div>
    </nav>
  );
}
