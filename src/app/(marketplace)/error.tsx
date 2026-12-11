"use client";
import { ErrorState } from "@/components/patterns/error-state";

export default function MarketplaceError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="container-page py-20">
      <ErrorState onRetry={reset} reference={error.digest} />
    </div>
  );
}
