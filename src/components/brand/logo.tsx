import Link from "next/link";
import { cn } from "@/lib/utils";

export const BRAND = {
  name: "PRESORA",
  display: "Presora",
  tagline: "Early Education. Better Managed.",
  taglineAz: "Erkən təhsil. Daha yaxşı idarəetmə.",
} as const;

/**
 * Mark: a geometric "P" — a single stroke that rises and opens into an arch (a threshold),
 * with a bronze point marking the first step. Works at 16 px (favicon) and as an app tile.
 */
export function LogoMark({ className, inverted = false }: { className?: string; inverted?: boolean }) {
  const tile = inverted ? "#FFFFFF" : "#172C35";
  const ink = inverted ? "#172C35" : "#FFFFFF";
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8", className)} aria-hidden>
      <rect width="32" height="32" rx="7" fill={tile} />
      <path d="M11.5 24.5V7.5h5.25a5.25 5.25 0 0 1 0 10.5H11.5" fill="none" stroke={ink} strokeWidth="3" strokeLinejoin="round" />
      <circle cx="21.75" cy="23" r="1.9" fill="#B58B56" />
    </svg>
  );
}

export function Wordmark({ className, inverted = false }: { className?: string; inverted?: boolean }) {
  return (
    <span
      className={cn(
        "font-display text-[17px] leading-none font-bold tracking-[0.18em]",
        inverted ? "text-white" : "text-navy-800",
        className,
      )}
    >
      PRESORA
    </span>
  );
}

export function Logo({
  href = "/",
  inverted = false,
  className,
  compact = false,
}: {
  href?: string;
  inverted?: boolean;
  className?: string;
  compact?: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center gap-2.5 rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30",
        className,
      )}
      aria-label="Presora — ana səhifə"
    >
      <LogoMark inverted={inverted} className="size-7" />
      {!compact && <Wordmark inverted={inverted} />}
    </Link>
  );
}
