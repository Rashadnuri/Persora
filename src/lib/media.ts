import manifest from "./media-manifest.json";

export interface PhotoAsset {
  src: string;
  alt: string;
  credit?: string;
}

type Manifest = {
  site: Record<string, string>;
  kindergartens: Record<string, Record<string, string>>;
  credits: Record<string, string>;
};
const M = manifest as Manifest;

export function sitePhoto(key: string, alt: string): PhotoAsset | null {
  const src = M.site[key];
  return src ? { src, alt, credit: M.credits[src] } : null;
}
