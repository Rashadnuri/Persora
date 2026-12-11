import "server-only";
import { publicDb } from "../auth/viewer";
import { isBackendConfigured } from "../env";
import { demoListing, demoSearch, DEMO_REFERENCE } from "../demo/marketplace-demo";
import { getListing, getReference, searchListings, type ListingDetail, type Reference, type SearchFilters } from "./marketplace";

/**
 * Where the public marketplace reads from. With a configured backend: the database under RLS.
 * Without one (e.g. a Vercel preview before Supabase is connected): the static, clearly labelled
 * DEMO dataset. The switch is automatic, so connecting Supabase needs no code change.
 */
export const isMarketplaceDemo = (): boolean => !isBackendConfigured();

type SearchResult = ReturnType<typeof demoSearch>;

export async function loadSearch(f: SearchFilters): Promise<{ ref: Reference; result: SearchResult }> {
  if (isMarketplaceDemo()) return { ref: DEMO_REFERENCE, result: demoSearch(f) };
  return publicDb(async (tx) => ({ ref: await getReference(tx), result: await searchListings(tx, f) }));
}

export async function loadListing(slug: string): Promise<ListingDetail | null> {
  if (isMarketplaceDemo()) return demoListing(slug);
  return publicDb((tx) => getListing(tx, slug));
}
