"use client";
import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** URL-backed state: keeps filters, open sheets and tabs shareable and back-button friendly. */
export function useQueryParams() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const set = React.useCallback(
    (patch: Record<string, string | null | undefined>) => {
      const next = new URLSearchParams(sp.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v == null || v === "") next.delete(k);
        else next.set(k, v);
      }
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [sp, router, pathname],
  );
  return { get: (k: string) => sp.get(k), set };
}

export function useQueryParam(key: string, fallback = "") {
  const { get, set } = useQueryParams();
  const value = get(key) ?? fallback;
  const setValue = React.useCallback((v: string | null) => set({ [key]: v === fallback ? null : v }), [set, key, fallback]);
  return [value, setValue] as const;
}
