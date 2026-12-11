import Image from "next/image";
import { ImageIcon } from "lucide-react";
import type { PhotoAsset } from "@/lib/media";
import { cn } from "@/lib/utils";

/**
 * Photograph or an honest, quiet empty frame. Never substitutes illustrations or
 * unrelated stock imagery for a real place.
 */
export function Photo({
  photo,
  className,
  sizes = "(min-width: 1024px) 50vw, 100vw",
  priority = false,
  fallback,
  imgClassName,
  children,
}: {
  photo: PhotoAsset | null | undefined;
  className?: string;
  sizes?: string;
  priority?: boolean;
  fallback?: React.ReactNode;
  imgClassName?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className={cn("relative overflow-hidden bg-ivory-200", className)}>
      {photo ? (
        <Image src={photo.src} alt={photo.alt} fill sizes={sizes} priority={priority} className={cn("object-cover", imgClassName)} />
      ) : (
        (fallback ?? <PhotoPending />)
      )}
      {children}
    </div>
  );
}

export function PhotoPending({ label = "Foto əlavə edilməyib", className }: { label?: string; className?: string }) {
  return (
    <div className={cn("absolute inset-0 flex items-end p-4", className)} role="img" aria-label={label}>
      <div className="absolute inset-3 rounded-[inherit] border border-dashed border-ivory-400" aria-hidden />
      <span className="relative inline-flex items-center gap-1.5 text-[12px] text-charcoal-500">
        <ImageIcon className="size-3.5" aria-hidden /> {label}
      </span>
    </div>
  );
}

/**
 * Editorial cover for a listing without photography: the programme as a typographic plate.
 * Intentional, quiet, and honest — it never pretends to be a photo of the place.
 */
export function EditorialCover({ kicker, title, note }: { kicker: string; title: string; note?: string }) {
  return (
    <div className="absolute inset-0 flex flex-col justify-end bg-[#e8ebe7] p-5" role="img" aria-label={`${title} — foto əlavə edilməyib`}>
      <p className="border-t border-navy-800/10 pt-3 text-[11px] font-medium tracking-[0.12em] text-charcoal-500 uppercase">{kicker}</p>
      <p className="mt-1 font-display text-[22px] leading-tight font-medium tracking-[-0.02em] text-navy-800/85">{title}</p>
      {note && (
        <p className="mt-3 inline-flex items-center gap-1.5 text-[11px] text-charcoal-500">
          <ImageIcon className="size-3.5" aria-hidden /> {note}
        </p>
      )}
    </div>
  );
}
