# 06 — Design System & Component Architecture

> This document describes the system **as implemented** in `src/`. The living reference is the
> `/dizayn-sistemi` route (`src/components/design-system/showcase.tsx`): swatches with WCAG contrast
> labels, type scale, radii and shadows, every control and status, the four data states, overlays and toasts.

## 0. Brand

**Presora** — *Early Education. Better Managed.* Wordmark: `PRESORA` in Manrope 700, tracking 0.18em.
Mark: a geometric "P" drawn as one stroke that rises and opens into an arch (a threshold), on a navy tile,
with a bronze point. Files: `src/components/brand/logo.tsx` (`LogoMark`, `Wordmark`, `Logo`, `BRAND`),
favicon `src/app/icon.svg`. No mascots, toys or children's faces in the identity.

## 1. One system, three surfaces

One token set, one component library, three **surfaces**. A route-group layout sets
`data-surface="marketplace|dashboard|portal"` on its root; that swaps only semantic tokens.

| | Public site (`/`, `/bagcalar`, `/platforma`…) | Dashboard (`/app/[org]/…`) | Parent portal (`/valideyn/…`) |
|--|--|--|--|
| Character | Editorial, calm, premium | Enterprise: dense, precise, quiet | Mature, calm, secure |
| Ground | `ivory-100` #F5F5F1 | `#f6f6f3` + navy-900 sidebar | `ivory-100` |
| Navigation | Compact sticky top bar, centred links | Sidebar ≥ `lg`; bottom bar + "more" below | Left rail ≥ `lg`; 4-tab bar + "Daha çox" |

### Explicitly avoided
Pastel colour fields, illustrations and cartoon imagery, decorative gradients, glassmorphism, emoji icons,
pill-shaped everything, colourful charts without meaning. **Every KPI tile and preview is a link or button**
into the real screen it summarises.

## 2. Tokens (`src/app/globals.css`)

```
L0 primitives  @theme { --color-navy-800 … }   → utilities: bg-navy-800, text-forest-700
L1 semantics   :root / [data-surface] { --primary, --background, --border … }  (shadcn contract)
```

### 2.1 Brand primitives

| Ramp | Anchor | Role |
|------|--------|------|
| **Navy** | `800 #172C35` | Primary: buttons, headings, footer, dashboard sidebar, primary chart series |
| **Forest** | `700 #24534D` (dark end converges on navy) | Secondary: verified marks, active states, progress |
| **Ivory** | `100 #F5F5F1` ground · `200 #ECEFEA` muted surface · `300 #E2E6E2` border | Backgrounds |
| **Charcoal** | `900 #202B30` text · `500 #646F74` secondary text (4.7:1 on ivory) | Ink |
| **Bronze** (`amber-*`) | `500 #B58B56` · text at `600 #93703F` | Restrained highlights only: the eyebrow hairline on hero/feature kickers, active rail marker, rating stars. Never as eyebrow text colour or a fill |
| Sage | grey-green neutral | Chips, secondary data |

Surface is white `#FFFFFF`. Rules: navy and forest are used selectively; no large saturated surfaces
except the footer, the management section and the dashboard sidebar.

### 2.2 Status tokens

| Status | Text | Background | Used for |
|--------|------|-----------|---------|
| success | `#32765B` / 700 `#285F49` | `#EDF5F1` | Payment **confirmed**, present |
| warning | `#B78338` (icons) / 700 `#855D22` (text) | `#F9F3E9` | **Pending confirmation**, late |
| danger | `#B94D4D` | `#F9EEEE` | Overdue, absent, rejected, errors |
| info | `#3E6079` | `#EEF2F5` | Partially paid, excused |

Status is always **icon + label + colour**. `pending_confirmation` is never shown as paid.

### 2.3 Radius, shadow, motion
- Radius (disciplined): `xs 3` · `sm 4` (chips) · `md 6` (controls) · `lg 8` (cards) · `xl 10` (media) · `2xl 14` px.
- Shadows are navy-tinted and faint; cards are border-first (`border` + optional `xs`).
- Motion 150–300 ms, `--ease-out-soft`; used for state changes (hover lift on previews, image zoom 1.02–1.03,
  dialog fade/zoom, skeleton shimmer). `prefers-reduced-motion` disables it globally.

## 2.4 Photography (`src/lib/media.ts`, `src/components/patterns/photo.tsx`)

Real, licensed photography only — never illustrations or unrelated stock in place of a real kindergarten.
Drop files into `public/images/…` (see `public/images/README.md`); `scripts/gen-media.mjs` (runs on
`predev`/`prebuild`, or `pnpm media`) writes `src/lib/media-manifest.json` and the UI picks them up:
hero, parent-experience panel, listing covers, profile gallery, portal kindergarten and daily-report photos.
Until a slot has a file, it renders an honest empty state (`EditorialCover`: district kicker + approach set in Manrope on a quiet tonal plate, labelled "Foto əlavə edilməyib"; or `PhotoPending`), and the hero
shows real product UI (`components/marketplace/product-previews.tsx`) rendered from the labelled demo data.

## 3. Typography

Fonts load through `next/font` with the `latin-ext` subset, which covers Ə ə, İ ı, Ğ ğ, Ş ş, Ç ç, Ö ö, Ü ü.
Add the `cyrillic` subset when Russian ships.

| Use | Font |
|-----|------|
| Headings (`h1`–`h4`, `font-display`) | **Manrope 600** (semibold), negative tracking (−0.01 to −0.035em), `text-balance`, navy-800 |
| UI and body | **Inter**, features `cv11` and `ss01`; `tabular-nums` for figures |

Scale in use: hero 36→54 px, page/section titles 28–38 px, section headings 18–22 px, body 14–16 px,
captions 12–13 px, `text-2xs` (11 px) only for overline labels and badges.

## 4. Layout and breakpoints

- Spacing on Tailwind's 4 px scale. Marketplace content max 1240 px. The dashboard sidebar is 248 px. The
  portal is max 1152 px with a 224 px rail beside the content.
- Grids that contain charts or tables use `*:min-w-0` so children can shrink. Segmented tabs scroll
  horizontally instead of overflowing.
- Verified breakpoints: **375, 390, 768, 1024, 1440, 1920 px**. Every route was swept for horizontal overflow and
  console errors.

| Token | Min width | Behaviour change |
|-------|-----------|------------------|
| base | 0 | Single column; bottom tab bars; tables become card lists |
| `sm` | 640 | Two-column cards; inline form rows |
| `md` | 768 | Teacher roll-call target; two-column dashboard grids |
| `lg` | 1024 | Dashboard sidebar and portal rail appear |
| `xl` | 1280 | Three-column marketplace grid; wide dashboard layout |

## 5. Component inventory

```
components/ui/*          L1 primitives (shadcn-style on radix-ui, owned)
components/patterns/*    L2 surface-agnostic patterns
components/brand/*       Logo, SceneArt (SVG illustrations)
components/{marketplace,dashboard,portal}/*   L3 domain + shells
app/**/page.tsx          composition only (+ Suspense boundaries)
```

**L1 primitives:** Accordion, Avatar, Badge, Button (variants `default/secondary/outline/ghost/link/destructive`,
sizes, `loading`), Card, Checkbox, Command (cmdk), Dialog, DropdownMenu, Input, Label, Popover, Progress,
RadioGroup, Select, Separator, Sheet, Skeleton, Slider, Sonner (toasts with undo actions), Switch, Table,
Tabs (segmented and underline), Textarea, ToggleGroup, Tooltip.

**L2 patterns**

| Pattern | Notes |
|---------|-------|
| `PageHeader` | Title, description, action slot |
| `DataTable` | Sort (Azerbaijani collation via `azCompare`), row selection, bulk actions, responsive card mode, built-in empty state |
| `StatCard` | Value, delta, progress, and an `href` or `onClick` (no dead KPIs) |
| `StatusBadge` | Single source for finance, attendance, listing and inquiry statuses |
| `Money` / `formatMoney` | Minor units in. Deterministic az/ru/en separators (no `Intl`, to avoid SSR/CSR drift). Decimals shown only when needed (`275,50 ₼`) |
| `ChartFrame` | Recharts wrapper: title, definition line, fills its height |
| `EmptyState` / `ErrorState` | Explain why and what to do next; retry or clear-filters actions |
| `Field` | Label, hint, error with `aria-describedby`, optional marker |
| `SearchInput`, `Pagination`, `Rating`, `DemoRibbon` | Shared across surfaces. `DemoRibbon` is a single quiet ivory line, never a coloured banner |
| `Eyebrow` | The only kicker style: 24px hairline + 12px tracked caps in charcoal-500 (`inverted` on navy, `accent` = bronze hairline for hero-level kickers) |

**Restraint rules (second critique).** Status colour marks exceptions, not the normal state: routine table states (e.g. "Aktiv") are a 6px dot + text; filled badges are for finance and attendance states that need action. Avatars use one neutral ivory tint (no colour coding by gender or role). Card headers carry no decorative icon tiles; KPI tiles show the icon in charcoal-400, top-aligned, with the hover chevron appearing only on hover. Chips and filter toggles are `rounded-md`, never pills. Active selection (chips, pagination, progress) uses navy-800, not forest.

**L3 highlights**
- **Public site:** SiteHeader (centred nav: Bağçalar · Necə işləyir? · Platforma · Əlaqə), HeroSearch
  (city/district, age group, teaching language, programme → `/bagcalar` URL filters), ProductPreviews
  (profile, parent "today", dashboard window — each links into the live demo), `/platforma` product page,
  SearchExplorer (URL-synced filters, grid/list view, sort, pagination),
  KindergartenCard, KindergartenProfile with SectionNav, Gallery lightbox, InquiryForms (visit and
  inquiry, validated), FAQ explorer, favourites.
- **Dashboard:**
  - Overview: KPIs, attendance chart with 7/30-day toggle, pending actions with undo, finance chart,
    occupancy, activity, inquiries.
  - Children: filter tiles, table, profile sheet, add dialog.
  - Teachers: role menu and invite.
  - Classrooms: roster sheet.
  - Attendance: roll call with lock rules.
  - Lessons: weekly planner.
  - Finance: invoices, payments, pending queue, record-payment allocation preview, void and reject with a
    reason, aging buckets, CSV export.
  - Reports: real CSVs built from the demo data.
  - Messages: guardian threads, search, unread filter, reply with validation; live unread badge in the sidebar.
  - Settings: dirty-tracking save bar.
  - Command palette (⌘K).
- **Portal:**
  - Home: hero, announcement acknowledgement, today, payment, menu allergy check.
  - Daily timeline and photo lightbox; weekly lessons for the child's group; attendance calendar and absence report.
  - Development, weekly menu with allergen flags.
  - Finance: invoices, history including pending, IBAN copy, "report a payment" that enters a pending queue.
  - Messages, notifications, kindergarten info with `.ics` download.

### Forms standard
React Hook Form with `zodResolver` (zod 4). Errors are inline and linked by `aria-describedby`. The submit
button shows a pending state. A success toast confirms routine actions; consequential ones show a persistent
result, such as a receipt number.

### URL-backed UI state
Sheets, dialogs, tabs and filters are driven by query params (`?child=`, `?invoice=`, `?new=1`, `?tab=`,
`?status=` …) through `useQueryParams`. Back and forward navigation and shared links restore the exact view.

## 6. States catalogue

| State | Standard |
|-------|----------|
| Loading | Route `loading.tsx` with shape-matched skeletons; `Suspense` around search-param consumers; inline button spinners |
| Empty | Explains why and what to do next (first use vs filtered-empty with "clear filters") |
| Error | Field → inline; section → `ErrorState` with retry; route → `error.tsx` |
| Success | Toast (with **Undo** where reversible); persistent confirmation for finance |
| Pending confirmation | Warning styling and copy; never counted as paid |
| Demo data | Persistent `DemoRibbon` on every surface; "DEMO" tags on listing covers and previews; "demo rəy" on reviews |

## 7. Imagery

See §2.4. Photography slots only; no illustrations, no stock standing in for a named kindergarten. Photos
of children require guardian media consent and are visible only to that child's guardians.

## 8. Accessibility (WCAG 2.2 AA)
- Text contrast ≥ 4.5:1 (ratios shown in the showcase swatches). The focus ring is 2 px `--ring` with a
  2 px offset.
- Radix primitives for dialogs, menus, tabs, radio and toggle groups. Real `<table>` elements on desktop.
- Icon-only buttons have `aria-label`. Status is never conveyed by colour alone. Touch targets are at least
  40 px on portal and mobile.
- `<html lang="az">`. Reduced motion is respected.

## 9. Localisation and formatting
- Azerbaijani by default. Copy is currently inline in components; extracting it to `next-intl` messages
  (az/ru/en) is the next step.
- `formatDate` (date-fns `az`) lowercases month and weekday names mid-sentence, as Azerbaijani requires.
  Headings that start with a date use `first-letter:uppercase`.
- Sorting uses `azCompare` (alphabet order a b c ç d e ə f g ğ h x ı i j k q l m n o ö p r s ş t u ü v y z).

## 10. Data visualisation
Recharts in `ChartFrame`. Forest/navy is the primary series and a light sage-grey the comparison series.
Bronze is used only for targets or warnings. Axes are muted and gridlines horizontal only. Every chart states its definition,
for example "Yalnız əməkdaş tərəfindən təsdiqlənmiş ödənişlər nəzərə alınır".
