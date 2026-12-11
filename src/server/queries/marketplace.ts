import "server-only";
import type { Tx } from "../db/client";

/**
 * Public marketplace reads. Every query runs as `anon` under RLS: only published listings of
 * ACTIVE + APPROVED organizations are visible (private.org_is_public), and only public projections
 * (v_public_branches, v_public_teachers) are used — never children, guardians or staff records.
 */

export type Availability = "available" | "limited" | "waitlist" | "not_stated";
type I18n = Record<string, string> | null;
export const tr = (v: I18n | undefined, fallback = ""): string => (v ? v.az ?? v.en ?? Object.values(v)[0] ?? fallback : fallback);

export interface Reference {
  cities: { id: number; slug: string; name: string }[];
  districts: { id: number; cityId: number; slug: string; name: string }[];
  services: { id: number; slug: string; name: string }[];
  approaches: { id: number; slug: string; name: string }[];
  languages: { code: string; name: string }[];
}

export async function getReference(tx: Tx): Promise<Reference> {
  const cities = await tx<{ id: number; slug: string; name: I18n }[]>`select id, slug, name from public.cities order by sort, id`;
  const districts = await tx<{ id: number; cityId: number; slug: string; name: I18n }[]>`select id, city_id, slug, name from public.districts order by name->>'az'`;
  const services = await tx<{ id: number; slug: string; name: I18n }[]>`select id, slug, name from public.services order by id`;
  const approaches = await tx<{ id: number; slug: string; name: I18n }[]>`select id, slug, name from public.educational_approaches order by id`;
  const languages = await tx<{ code: string; name: I18n }[]>`select code, name from public.instruction_languages order by code`;
  return {
    cities: cities.map((c) => ({ ...c, name: tr(c.name) })),
    districts: districts.map((d) => ({ ...d, name: tr(d.name) })),
    services: services.map((s) => ({ ...s, name: tr(s.name) })),
    approaches: approaches.map((a) => ({ ...a, name: tr(a.name) })),
    languages: languages.map((l) => ({ ...l, name: tr(l.name) })),
  };
}

export interface SearchFilters {
  q: string;
  city: string;
  district: string;
  ageMonths: number | null;
  minPrice: number | null; // whole AZN
  maxPrice: number | null;
  approach: string[];
  lang: string[];
  service: string[];
  available: boolean;
  sort: "relevance" | "price_asc" | "price_desc" | "rating" | "newest";
  page: number;
}

export interface ListingCard {
  id: string;
  slug: string;
  name: string;
  headline: string;
  city: string | null;
  district: string | null;
  ageMinMonths: number | null;
  ageMaxMonths: number | null;
  priceFromMinor: number | null;
  priceToMinor: number | null;
  pricePeriod: string | null;
  languages: string[];
  approaches: string[];
  ratingAvg: number | null;
  ratingCount: number;
  availability: Availability;
  isDemo: boolean;
  coverPath: string | null;
}

export const PAGE_SIZE = 12;

export async function searchListings(tx: Tx, f: SearchFilters) {
  const like = f.q.trim() ? `%${f.q.trim().replace(/[\\%_]/g, (m) => `\\${m}`)}%` : null;
  const offset = (Math.max(1, f.page) - 1) * PAGE_SIZE;
  const order =
    f.sort === "price_asc" ? tx`l.price_from_minor asc nulls last, l.name`
    : f.sort === "price_desc" ? tx`l.price_from_minor desc nulls last, l.name`
    : f.sort === "rating" ? tx`l.rating_avg desc nulls last, l.rating_count desc, l.name`
    : f.sort === "newest" ? tx`l.published_at desc nulls last`
    : like ? tx`(l.name ilike ${like}) desc, l.rating_count desc, l.name` : tx`l.rating_count desc, l.published_at desc nulls last`;
  const rows = await tx<(ListingCard & { total: number; ratingAvg: string | null })[]>`
    with base as (
      select l.*, public.listing_availability(l.id)::text as availability
      from public.listings l
      left join public.cities c on c.id = l.city_id
      left join public.districts d on d.id = l.district_id
      where l.status = 'published'
        and (${like}::text is null or l.name ilike ${like} or coalesce(l.search_document, '') ilike ${like} or l.headline->>'az' ilike ${like})
        and (${f.city || null}::text is null or c.slug = ${f.city || null})
        and (${f.district || null}::text is null or d.slug = ${f.district || null})
        and (${f.ageMonths}::int is null or (coalesce(l.age_min_months, 0) <= ${f.ageMonths} and coalesce(l.age_max_months, 999) >= ${f.ageMonths}))
        and (${f.maxPrice}::int is null or l.price_from_minor <= ${f.maxPrice ?? 0}::bigint * 100)
        and (${f.minPrice}::int is null or coalesce(l.price_to_minor, l.price_from_minor) >= ${f.minPrice ?? 0}::bigint * 100)
        and (cardinality(${f.lang}::text[]) = 0 or l.languages @> ${f.lang}::text[])
        and (cardinality(${f.approach}::text[]) = 0 or l.approach_ids && (select array_agg(id) from public.educational_approaches where slug = any(${f.approach}::text[])))
        and (cardinality(${f.service}::text[]) = 0 or l.service_ids @> (select coalesce(array_agg(id), '{}') from public.services where slug = any(${f.service}::text[])))
    )
    select l.id, l.slug, l.name, coalesce(l.headline->>'az', '') as headline,
           c.name->>'az' as city, d.name->>'az' as district,
           l.age_min_months, l.age_max_months, l.price_from_minor, l.price_to_minor, l.price_period::text as price_period,
           coalesce(l.languages, '{}') as languages,
           coalesce((select array_agg(a.name->>'az' order by a.id) from public.educational_approaches a where a.id = any(l.approach_ids)), '{}') as approaches,
           l.rating_avg::text as rating_avg, l.rating_count, coalesce(l.availability, 'not_stated') as availability, l.is_demo,
           (select m.storage_path from public.listing_media m where m.listing_id = l.id order by m.is_cover desc, m.sort limit 1) as cover_path,
           count(*) over ()::int as total
    from base l
    left join public.cities c on c.id = l.city_id
    left join public.districts d on d.id = l.district_id
    where (${f.available} = false or l.availability in ('available', 'limited'))
    order by ${order}
    limit ${PAGE_SIZE} offset ${offset}`;
  const total = rows[0]?.total ?? 0;
  return {
    items: rows.map(({ total: _t, ratingAvg, ...r }) => ({ ...r, ratingAvg: ratingAvg === null ? null : Number(ratingAvg) })) as ListingCard[],
    total,
    page: Math.max(1, f.page),
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
  };
}

export async function countPublished(tx: Tx) {
  const [r] = await tx<{ n: number }[]>`select count(*)::int as n from public.listings where status = 'published'`;
  return r?.n ?? 0;
}

export interface ListingDetail extends ListingCard {
  organizationId: string;
  branchId: string;
  description: string;
  priceIncludes: string[];
  services: string[];
  dailySchedule: { time: string; title: string }[];
  facilities: string[];
  contactPhone: string | null;
  contactEmail: string | null;
  branch: { name: string; addressLine: string | null; phone: string | null; email: string | null; openingHours: unknown } | null;
  programs: { id: string; title: string; description: string; ageMinMonths: number | null; ageMaxMonths: number | null; priceMinor: number | null }[];
  teachers: { id: string; fullName: string; position: string | null; bio: string }[];
  reviews: { id: string; rating: number; body: string; createdAt: Date; orgResponse: string | null }[];
}

const asStrings = (v: unknown): string[] => {
  if (Array.isArray(v)) return v.map((x) => (typeof x === "string" ? x : tr(x as I18n))).filter(Boolean);
  if (v && typeof v === "object") {
    const t = (v as Record<string, unknown>).az;
    if (Array.isArray(t)) return t.filter((x): x is string => typeof x === "string");
  }
  return [];
};

export async function getListing(tx: Tx, slug: string): Promise<ListingDetail | null> {
  const [l] = await tx<Record<string, unknown>[]>`
    select l.*, public.listing_availability(l.id)::text as availability_level, c.name->>'az' as city_name, d.name->>'az' as district_name,
           coalesce((select array_agg(a.name->>'az' order by a.id) from public.educational_approaches a where a.id = any(l.approach_ids)), '{}') as approach_names,
           coalesce((select array_agg(s.name->>'az' order by s.id) from public.services s where s.id = any(l.service_ids)), '{}') as service_names,
           (select m.storage_path from public.listing_media m where m.listing_id = l.id order by m.is_cover desc, m.sort limit 1) as cover
    from public.listings l
    left join public.cities c on c.id = l.city_id
    left join public.districts d on d.id = l.district_id
    where l.slug = ${slug} and l.status = 'published'`;
  if (!l) return null;
  const id = l.id as string;
  const [branch] = await tx<NonNullable<ListingDetail["branch"]>[]>`
    select name, address_line, phone, email::text as email, opening_hours from public.v_public_branches where listing_slug = ${slug}`;
  const programs = await tx<{ id: string; title: I18n; description: I18n; ageMinMonths: number | null; ageMaxMonths: number | null; priceMinor: number | null }[]>`
    select id, title, description, age_min_months, age_max_months, price_minor from public.listing_programs where listing_id = ${id} order by sort, id`;
  const teachers = await tx<{ id: string; fullName: string; position: string | null; bio: I18n }[]>`
    select id, full_name, position, bio from public.v_public_teachers where listing_slug = ${slug} order by full_name`;
  const reviews = await tx<{ id: string; rating: number; body: string; createdAt: Date; orgResponse: string | null }[]>`
    select id, rating, body, created_at, org_response from public.reviews where listing_id = ${id} and status = 'published' order by created_at desc limit 50`;
  const schedule = Array.isArray(l.dailySchedule) ? (l.dailySchedule as { time?: string; title?: unknown }[]) : [];
  return {
    id,
    slug: l.slug as string,
    name: l.name as string,
    headline: tr(l.headline as I18n),
    description: tr(l.description as I18n),
    city: (l.cityName as string) ?? null,
    district: (l.districtName as string) ?? null,
    ageMinMonths: (l.ageMinMonths as number) ?? null,
    ageMaxMonths: (l.ageMaxMonths as number) ?? null,
    priceFromMinor: (l.priceFromMinor as number) ?? null,
    priceToMinor: (l.priceToMinor as number) ?? null,
    pricePeriod: (l.pricePeriod as string) ?? null,
    languages: (l.languages as string[]) ?? [],
    approaches: (l.approachNames as string[]) ?? [],
    services: (l.serviceNames as string[]) ?? [],
    ratingAvg: l.ratingAvg === null ? null : Number(l.ratingAvg),
    ratingCount: (l.ratingCount as number) ?? 0,
    availability: ((l.availabilityLevel as Availability) ?? "not_stated"),
    isDemo: Boolean(l.isDemo),
    coverPath: (l.cover as string) ?? null,
    organizationId: l.organizationId as string,
    branchId: l.branchId as string,
    priceIncludes: asStrings(l.priceIncludes),
    facilities: asStrings(l.facilities),
    dailySchedule: schedule.map((s) => ({ time: String(s.time ?? ""), title: typeof s.title === "string" ? s.title : tr(s.title as I18n) })).filter((s) => s.time && s.title),
    contactPhone: (l.contactPhone as string) ?? null,
    contactEmail: (l.contactEmail as string) ?? null,
    branch: branch ?? null,
    programs: programs.map((p) => ({ ...p, title: tr(p.title), description: tr(p.description) })),
    teachers: teachers.map((t) => ({ ...t, bio: tr(t.bio) })),
    reviews,
  };
}
