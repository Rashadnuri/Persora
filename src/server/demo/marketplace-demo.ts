import "server-only";
import type { ListingCard, ListingDetail, Reference, SearchFilters } from "../queries/marketplace";
import { PAGE_SIZE } from "../queries/marketplace";

/**
 * Static DEMO marketplace, served only while no database is configured (see marketplace-source.ts).
 * Every kindergarten here is invented and named "DEMO — …"; there are no reviews, ratings, teachers
 * or phone numbers, so nothing can be mistaken for a real business. Reference lists mirror
 * supabase/migrations/20261211240000_reference_data.sql so filters behave as they will live.
 */

export const DEMO_REFERENCE: Reference = {
  cities: [
    { id: 1, slug: "baki", name: "Bakı" },
    { id: 2, slug: "sumqayit", name: "Sumqayıt" },
    { id: 3, slug: "gence", name: "Gəncə" },
    { id: 4, slug: "mingecevir", name: "Mingəçevir" },
    { id: 5, slug: "lenkeran", name: "Lənkəran" },
    { id: 6, slug: "seki", name: "Şəki" },
    { id: 7, slug: "naxcivan", name: "Naxçıvan" },
  ],
  districts: ([
    ["binegedi", "Binəqədi"], ["qaradag", "Qaradağ"], ["xetai", "Xətai"], ["xezer", "Xəzər"], ["nerimanov", "Nərimanov"],
    ["nesimi", "Nəsimi"], ["nizami", "Nizami"], ["sabuncu", "Sabunçu"], ["sebail", "Səbail"], ["suraxani", "Suraxanı"],
    ["yasamal", "Yasamal"], ["pirallahi", "Pirallahı"],
  ] as [string, string][]).map(([slug, name], i) => ({ id: i + 1, cityId: 1, slug, name }))
    .concat([{ id: 13, cityId: 3, slug: "kepez", name: "Kəpəz" }, { id: 14, cityId: 3, slug: "nizami", name: "Nizami" }])
    .sort((a, b) => a.name.localeCompare(b.name, "az")),
  services: ([
    ["meals", "Qidalanma"], ["transport", "Nəqliyyat xidməti"], ["extended-hours", "Uzadılmış iş saatı"], ["medical-room", "Tibb otağı"],
    ["outdoor-play", "Açıq oyun meydançası"], ["swimming", "Üzgüçülük"], ["music", "Musiqi"], ["art", "Rəsm və əl işləri"],
    ["sport", "İdman"], ["speech-therapy", "Loqoped"], ["psychologist", "Psixoloq"], ["school-prep", "Məktəbə hazırlıq"],
  ] as [string, string][]).map(([slug, name], i) => ({ id: i + 1, slug, name })),
  approaches: ([
    ["montessori", "Montessori yönümlü"], ["reggio", "Reggio Emilia ilhamlı"], ["play-based", "Oyun əsaslı"],
    ["waldorf", "Waldorf ilhamlı"], ["steam", "STEAM yönümlü"], ["classic", "Klassik proqram"],
  ] as [string, string][]).map(([slug, name], i) => ({ id: i + 1, slug, name })),
  languages: [
    { code: "az", name: "Azərbaycan dili" }, { code: "en", name: "İngilis dili" },
    { code: "ru", name: "Rus dili" }, { code: "tr", name: "Türk dili" },
  ],
};

interface Seed {
  slug: string; name: string; headline: string; city: string; district: string | null;
  age: [number, number]; price: [number, number | null]; languages: string[]; approaches: string[]; services: string[];
  availability: ListingCard["availability"]; published: string; hours: string;
}

// Prices are whole AZN per month (stored as minor units below). Deliberately varied so filters and sorting can be tried.
const SEEDS: Seed[] = [
  { slug: "demo-gunesli", name: "DEMO — Günəşli Bağça", headline: "Kiçik qruplar və gündəlik açıq hava oyunları", city: "baki", district: "nesimi",
    age: [18, 72], price: [450, 550], languages: ["az", "en"], approaches: ["play-based"], services: ["meals", "outdoor-play", "music", "art"],
    availability: "available", published: "2026-11-02", hours: "08:00–19:00" },
  { slug: "demo-kicik-kesfler", name: "DEMO — Kiçik Kəşflər", headline: "Montessori yönümlü mühit, müstəqillik vərdişləri", city: "baki", district: "yasamal",
    age: [24, 72], price: [700, 850], languages: ["az", "ru", "en"], approaches: ["montessori"], services: ["meals", "psychologist", "school-prep", "art"],
    availability: "limited", published: "2026-10-15", hours: "08:30–18:30" },
  { slug: "demo-xezer-sahili", name: "DEMO — Xəzər Sahili", headline: "Dəniz kənarında geniş həyət və idman proqramı", city: "baki", district: "xezer",
    age: [36, 84], price: [380, null], languages: ["az"], approaches: ["classic"], services: ["meals", "transport", "sport", "outdoor-play"],
    availability: "available", published: "2026-09-20", hours: "08:00–18:00" },
  { slug: "demo-reng-cevresi", name: "DEMO — Rəng Çevrəsi", headline: "Reggio Emilia ilhamlı layihə əsaslı öyrənmə", city: "baki", district: "nerimanov",
    age: [24, 72], price: [600, 650], languages: ["az", "en"], approaches: ["reggio", "play-based"], services: ["meals", "art", "music", "medical-room"],
    availability: "waitlist", published: "2026-11-25", hours: "09:00–18:00" },
  { slug: "demo-stem-balaca", name: "DEMO — Balaca Mühəndis", headline: "STEAM yönümlü kiçik laboratoriya və robotexnika", city: "baki", district: "xetai",
    age: [48, 84], price: [800, 950], languages: ["az", "en", "tr"], approaches: ["steam"], services: ["meals", "school-prep", "extended-hours"],
    availability: "limited", published: "2026-12-01", hours: "08:00–20:00" },
  { slug: "demo-yasil-bag", name: "DEMO — Yaşıl Bağ", headline: "Waldorf ilhamlı ritm, təbiət və əl işləri", city: "gence", district: "kepez",
    age: [24, 72], price: [300, 350], languages: ["az", "ru"], approaches: ["waldorf"], services: ["meals", "outdoor-play", "art"],
    availability: "available", published: "2026-08-30", hours: "08:00–18:00" },
  { slug: "demo-dostluq", name: "DEMO — Dostluq Evi", headline: "Ailə mühiti, loqoped və psixoloq dəstəyi", city: "sumqayit", district: null,
    age: [12, 72], price: [280, null], languages: ["az", "ru"], approaches: ["classic", "play-based"], services: ["meals", "speech-therapy", "psychologist", "medical-room"],
    availability: "available", published: "2026-10-05", hours: "07:30–19:00" },
  { slug: "demo-mavi-kosk", name: "DEMO — Mavi Köşk", headline: "Üzgüçülük hovuzu və uzadılmış iş saatı", city: "baki", district: "sebail",
    age: [36, 84], price: [900, 1100], languages: ["az", "en", "ru"], approaches: ["classic", "steam"], services: ["meals", "swimming", "sport", "extended-hours", "transport"],
    availability: "not_stated", published: "2026-07-12", hours: "08:00–20:00" },
];

const nameOf = <T extends { slug: string; name: string }>(list: T[], slug: string) => list.find((x) => x.slug === slug)?.name ?? slug;
const districtName = (s: Seed) => (s.district ? DEMO_REFERENCE.districts.find((d) => d.slug === s.district && d.cityId === DEMO_REFERENCE.cities.find((c) => c.slug === s.city)!.id)?.name ?? null : null);

function card(s: Seed, i: number): ListingCard {
  return {
    id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
    slug: s.slug, name: s.name, headline: s.headline,
    city: nameOf(DEMO_REFERENCE.cities, s.city), district: districtName(s),
    ageMinMonths: s.age[0], ageMaxMonths: s.age[1],
    priceFromMinor: s.price[0] * 100, priceToMinor: s.price[1] === null ? null : s.price[1] * 100, pricePeriod: "monthly",
    languages: s.languages, approaches: s.approaches.map((a) => nameOf(DEMO_REFERENCE.approaches, a)),
    ratingAvg: null, ratingCount: 0, availability: s.availability, isDemo: true, coverPath: null,
  };
}

export function demoSearch(f: SearchFilters) {
  const q = f.q.trim().toLocaleLowerCase("az");
  let rows = SEEDS.map((s, i) => ({ s, c: card(s, i) })).filter(({ s, c }) =>
    (!q || [c.name, c.headline, c.city, c.district].some((v) => v?.toLocaleLowerCase("az").includes(q)))
    && (!f.city || s.city === f.city)
    && (!f.district || s.district === f.district)
    && (f.ageMonths === null || (s.age[0] <= f.ageMonths && s.age[1] >= f.ageMonths))
    && (f.maxPrice === null || s.price[0] <= f.maxPrice)
    && (f.minPrice === null || (s.price[1] ?? s.price[0]) >= f.minPrice)
    && f.lang.every((l) => s.languages.includes(l))
    && (f.approach.length === 0 || f.approach.some((a) => s.approaches.includes(a)))
    && f.service.every((x) => s.services.includes(x))
    && (!f.available || s.availability === "available" || s.availability === "limited"));
  const by = {
    price_asc: (a: Seed, b: Seed) => a.price[0] - b.price[0],
    price_desc: (a: Seed, b: Seed) => b.price[0] - a.price[0],
    newest: (a: Seed, b: Seed) => b.published.localeCompare(a.published),
  } as Record<string, (a: Seed, b: Seed) => number>;
  const cmp = by[f.sort] ?? ((a: Seed, b: Seed) => b.published.localeCompare(a.published));
  rows = rows.sort((a, b) => cmp(a.s, b.s) || a.c.name.localeCompare(b.c.name, "az"));
  const page = Math.max(1, f.page);
  return {
    items: rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((r) => r.c),
    total: rows.length,
    page,
    pages: Math.max(1, Math.ceil(rows.length / PAGE_SIZE)),
  };
}

export function demoListing(slug: string): ListingDetail | null {
  const i = SEEDS.findIndex((s) => s.slug === slug);
  if (i < 0) return null;
  const s = SEEDS[i]!;
  const c = card(s, i);
  return {
    ...c,
    organizationId: "00000000-0000-4000-8000-0000000000d0",
    branchId: "00000000-0000-4000-8000-0000000000d1",
    description: `${s.name} nümayiş üçün yaradılmış uydurma profildir. Real bağça deyil. Səhifənin quruluşunu göstərmək üçün proqram, gün rejimi və xidmətlər nümunə kimi doldurulub.`,
    priceIncludes: ["Gündəlik 3 dəfə qidalanma", "Tədris materialları"],
    services: s.services.map((x) => nameOf(DEMO_REFERENCE.services, x)),
    dailySchedule: [
      { time: s.hours.slice(0, 5), title: "Qəbul və sərbəst oyun" },
      { time: "09:30", title: "Səhər yeməyi" },
      { time: "10:00", title: "Qrup məşğələsi" },
      { time: "12:30", title: "Nahar və istirahət" },
      { time: "16:00", title: "Açıq havada oyun" },
    ],
    facilities: ["Oyun otağı", "Yataq otağı", "Həyət"],
    contactPhone: null,
    contactEmail: null,
    branch: { name: "DEMO filial", addressLine: "Nümunə ünvan", phone: null, email: null, openingHours: { text: s.hours } },
    programs: [
      { id: `${c.id}-p1`, title: "Kiçik qrup", description: "Nümunə proqram təsviri.", ageMinMonths: s.age[0], ageMaxMonths: Math.min(s.age[1], 48), priceMinor: c.priceFromMinor },
      { id: `${c.id}-p2`, title: "Böyük qrup", description: "Nümunə proqram təsviri.", ageMinMonths: Math.max(s.age[0], 48), ageMaxMonths: s.age[1], priceMinor: c.priceToMinor ?? c.priceFromMinor },
    ],
    teachers: [],
    reviews: [],
  };
}
