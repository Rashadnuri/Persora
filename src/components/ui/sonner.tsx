"use client";
import { Toaster as Sonner } from "sonner";
import { CircleCheck, CircleAlert, Info, TriangleAlert, LoaderCircle } from "lucide-react";

export function Toaster() {
  return (
    <Sonner
      position="bottom-right"
      icons={{
        success: <CircleCheck className="size-4 text-success-600" />,
        error: <CircleAlert className="size-4 text-danger-600" />,
        info: <Info className="size-4 text-info-600" />,
        warning: <TriangleAlert className="size-4 text-warning-600" />,
        loading: <LoaderCircle className="size-4 animate-spin text-charcoal-500" />,
      }}
      toastOptions={{
        classNames: {
          toast: "!rounded-md !border-border !bg-card !text-charcoal-900 !shadow-md !font-sans !gap-2.5",
          description: "!text-charcoal-500",
          actionButton: "!bg-forest-700 !text-white",
        },
      }}
    />
  );
}
