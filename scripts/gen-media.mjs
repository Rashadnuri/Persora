// Scans public/images and writes src/lib/media-manifest.json so components can show
// real photography as soon as licensed files are dropped in — no code change needed.
//   public/images/site/<key>.(jpg|jpeg|webp|png|avif)        e.g. hero, parents, management, approach-montessori
//   public/images/kindergartens/<slug>/<n>.(jpg|…)          n = gallery position, 1-based
//   public/images/credits.json  { "<served path>": "Photographer / source / licence" }  (optional)
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const pub = path.join(root, "public");
const EXT = /\.(jpe?g|webp|png|avif)$/i;
const out = { site: {}, kindergartens: {}, credits: {} };

const list = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir) : []);
for (const f of list(path.join(pub, "images/site"))) {
  if (EXT.test(f)) out.site[f.replace(EXT, "")] = `/images/site/${f}`;
}
for (const slug of list(path.join(pub, "images/kindergartens"))) {
  const dir = path.join(pub, "images/kindergartens", slug);
  if (!fs.statSync(dir).isDirectory()) continue;
  const files = list(dir).filter((f) => EXT.test(f));
  const bySlot = {};
  for (const f of files) {
    const n = Number.parseInt(f, 10);
    if (Number.isFinite(n) && n > 0) bySlot[n] = `/images/kindergartens/${slug}/${f}`;
  }
  if (Object.keys(bySlot).length) out.kindergartens[slug] = bySlot;
}
const creditsFile = path.join(pub, "images/credits.json");
if (fs.existsSync(creditsFile)) out.credits = JSON.parse(fs.readFileSync(creditsFile, "utf8"));

const target = path.join(root, "src/lib/media-manifest.json");
const next = JSON.stringify(out, null, 2) + "\n";
if (!fs.existsSync(target) || fs.readFileSync(target, "utf8") !== next) fs.writeFileSync(target, next);
console.log(`media: ${Object.keys(out.site).length} site, ${Object.keys(out.kindergartens).length} kindergarten folders`);
