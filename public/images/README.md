# Photography

Drop licensed photos here; `pnpm dev` / `pnpm build` (or `pnpm media`) regenerates
`src/lib/media-manifest.json` and the UI picks them up automatically.

| Slot | Path | Used on |
|------|------|---------|
| Hero interior | `site/hero.jpg` (landscape ≥ 1600 px, 4:5 or 1:1 crop safe) | Homepage hero |
| Parent experience | `site/parents.jpg` | Homepage "Valideyn təcrübəsi" |
| Management | `site/management.jpg` | Homepage "Bağçalar üçün" |
| Approaches | `site/approach-montessori.jpg`, `approach-reggio.jpg`, `approach-steam.jpg`, `approach-play.jpg` | Homepage "Təhsil yanaşmaları" |
| Kindergarten gallery | `kindergartens/<slug>/1.jpg … 5.jpg` (order = `gallery` captions in `src/lib/demo/marketplace.ts`) | Cards, profile gallery, parent portal |
| Daily report photos | `site/daily-1.jpg … daily-4.jpg` | Parent portal daily report |

Credits (optional): `credits.json` → `{ "/images/site/hero.jpg": "Name · Unsplash License" }`. Shown in captions.

Only use photos you have the right to publish. Photos of children need the guardian's media consent.
