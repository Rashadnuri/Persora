"use client";
import { RotateCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function ErrorState({
  title = "Məlumatı yükləmək mümkün olmadı",
  description = "Bağlantını yoxlayıb yenidən cəhd edin. Problem davam edərsə, dəstək xidmətinə müraciət edin.",
  onRetry,
  reference,
  className,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
  reference?: string;
  className?: string;
}) {
  return (
    <div role="alert" className={cn("flex flex-col items-center rounded-lg border border-danger-600/20 bg-danger-50/60 px-6 py-10 text-center", className)}>
      <div className="mb-4 flex size-11 items-center justify-center rounded-full bg-danger-50 ring-1 ring-danger-600/20">
        <TriangleAlert className="size-5 text-danger-600" />
      </div>
      <h3 className="font-display text-base font-semibold text-charcoal-900">{title}</h3>
      <p className="mt-1.5 max-w-sm text-sm text-charcoal-600">{description}</p>
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-5" onClick={onRetry}>
          <RotateCw /> Yenidən cəhd et
        </Button>
      )}
      {reference && <p className="mt-3 font-mono text-[11px] text-charcoal-500">İstinad: {reference}</p>}
    </div>
  );
}
