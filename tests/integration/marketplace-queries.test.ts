/**
 * Marketplace reads run as `anon` under RLS: only published listings of active, approved
 * organizations; only public projections of branches and teachers.
 */
import { describe, expect, it } from "vitest";
import { withRls } from "@/server/db/rls";
import { getListing, getReference, searchListings, type SearchFilters } from "@/server/queries/marketplace";

const base: SearchFilters = { q: "", city: "", district: "", ageMonths: null, minPrice: null, maxPrice: null, approach: [], lang: [], service: [], available: false, sort: "relevance", page: 1 };
const anon = <T,>(fn: Parameters<typeof withRls<T>>[2]) => withRls<T>(null, "test", fn);

describe("marketplace queries", () => {
  it("lists only public listings with live availability", async () => {
    const r = await anon((tx) => searchListings(tx, base));
    expect(r.items.map((i) => i.slug)).toEqual(["demo-a-main"]);
    expect(r.items[0]!.availability).toBe("available");
    expect(r.total).toBe(1);
  });
  it("applies text, language, age and sort filters", async () => {
    expect((await anon((tx) => searchListings(tx, { ...base, q: "zzz-nothing" }))).total).toBe(0);
    expect((await anon((tx) => searchListings(tx, { ...base, q: "demo", sort: "price_asc" }))).total).toBe(1);
    expect((await anon((tx) => searchListings(tx, { ...base, lang: ["fr"] }))).total).toBe(0);
    expect((await anon((tx) => searchListings(tx, { ...base, approach: ["montessori"], service: ["meals"] }))).total).toBe(0);
    expect((await anon((tx) => searchListings(tx, { ...base, ageMonths: 36, available: true, sort: "rating" }))).total).toBe(1);
  });
  it("loads a public profile without private data and hides drafts", async () => {
    const l = await anon((tx) => getListing(tx, "demo-a-main"));
    expect(l?.branch?.name).toBe("DEMO — Branch A1");
    expect(l?.teachers.map((t) => t.fullName)).toEqual(["DEMO Teacher One"]);
    expect(JSON.stringify(l)).not.toMatch(/DEMO Child|DEMO Mother|\+99450000000/);
    expect(await anon((tx) => getListing(tx, "demo-b-main"))).toBeNull();
  });
  it("serves reference data publicly", async () => {
    const ref = await anon((tx) => getReference(tx));
    expect(ref.cities.find((c) => c.slug === "baki")?.name).toBe("Bakı");
    expect(ref.districts.length).toBeGreaterThan(10);
  });
});
