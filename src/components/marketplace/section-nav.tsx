"use client";
import * as React from "react";
import { cn } from "@/lib/utils";

export function SectionNav({ items }: { items: { id: string; label: string }[] }) {
  const [active, setActive] = React.useState(items[0]?.id);
  React.useEffect(() => {
    const els = items.map((i) => document.getElementById(i.id)).filter(Boolean) as HTMLElement[];
    const obs = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (vis[0]) setActive(vis[0].target.id);
      },
      { rootMargin: "-140px 0px -55% 0px" },
    );
    els.forEach((e) => obs.observe(e));
    return () => obs.disconnect();
  }, [items]);
  return (
    <nav aria-label="Profil bölmələri" className="sticky top-16 z-30 -mx-5 border-b bg-ivory-100/92 px-5 backdrop-blur md:top-[72px] md:mx-0 md:px-0">
      <ul className="flex gap-6 overflow-x-auto scrollbar-none">
        {items.map((i) => (
          <li key={i.id}>
            <a
              href={`#${i.id}`}
              aria-current={active === i.id ? "true" : undefined}
              className={cn("block border-b-2 py-3.5 text-sm font-semibold whitespace-nowrap transition-colors", active === i.id ? "border-forest-700 text-forest-800" : "border-transparent text-charcoal-500 hover:text-charcoal-900")}
            >
              {i.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
