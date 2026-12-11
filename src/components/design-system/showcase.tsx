"use client";
import * as React from "react";
import { toast } from "sonner";
import { Baby, Bell, Check, Copy, Download, Inbox, Loader2, Plus, Search, Trash2 } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetBody, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { EmptyState } from "@/components/patterns/empty-state";
import { ErrorState } from "@/components/patterns/error-state";
import { Field } from "@/components/patterns/field";
import { Rating } from "@/components/patterns/rating";
import { SearchInput } from "@/components/patterns/search-input";
import { StatCard } from "@/components/patterns/stat-card";
import { StatusBadge, type StatusKey } from "@/components/patterns/status-badge";
import { SectionNav } from "@/components/marketplace/section-nav";
import { ListingCard } from "@/components/marketplace/listing-card";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

const SCALES: Record<string, [string, string][]> = {
  navy: [["50", "#eef2f3"], ["100", "#dbe3e6"], ["200", "#b7c6cc"], ["300", "#8ba2aa"], ["400", "#5f7c86"], ["500", "#415f69"], ["600", "#2d4852"], ["700", "#213a43"], ["800", "#172c35"], ["900", "#112129"], ["950", "#0b161b"]],
  forest: [["50", "#eef4f2"], ["100", "#dae7e3"], ["200", "#b6cfc8"], ["300", "#8bb0a7"], ["400", "#5f8e84"], ["500", "#417269"], ["600", "#30625b"], ["700", "#24534d"], ["800", "#1d4140"], ["900", "#172c35"], ["950", "#0f1e24"]],
  ivory: [["50", "#fafaf7"], ["100", "#f5f5f1"], ["200", "#eceeea"], ["300", "#e2e6e2"], ["400", "#cfd5d0"], ["500", "#b3bbb5"]],
  sage: [["50", "#f3f5f3"], ["100", "#e7ebe8"], ["200", "#d2dad5"], ["300", "#b2c0b7"], ["400", "#8ea196"], ["500", "#6f8479"], ["600", "#566a60"], ["700", "#44554d"]],
  amber: [["50", "#f8f4ee"], ["100", "#efe5d7"], ["200", "#e0ccb0"], ["300", "#cdb088"], ["400", "#c09c6d"], ["500", "#b58b56"], ["600", "#93703f"], ["700", "#735731"], ["800", "#574225"]],
  charcoal: [["50", "#f4f6f6"], ["100", "#e9eded"], ["200", "#d6dcdd"], ["300", "#b5bfc2"], ["400", "#8b979c"], ["500", "#646f74"], ["600", "#525d62"], ["700", "#3e494e"], ["800", "#2c373c"], ["900", "#202b30"], ["950", "#141c20"]],
};
const ROLES: Record<string, string> = { navy: "Əsas brend — 800 (#172C35): əsas düymələr, başlıqlar, naviqasiya", forest: "İkinci brend — 700 (#24534D): təsdiq, aktiv vəziyyət, qrafiklər", ivory: "Fon — 100 (#F5F5F1), səth 200 (#ECEFEA), sərhəd 300 (#E2E6E2)", sage: "Sakit neytral: çiplər, ikinci dərəcəli məlumat", amber: "Bürünc — 500 (#B58B56): yalnız məhdud vurğular", charcoal: "Mətn — 900 (#202B30), ikinci dərəcəli mətn 500" };

function luminance(hex: string) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m) as [number, number]; return (x + 0.05) / (y + 0.05); };

const SECTIONS = [
  { id: "reng", label: "Rəng" },
  { id: "tipografiya", label: "Tipoqrafiya" },
  { id: "forma", label: "Forma və kölgə" },
  { id: "duymeler", label: "Düymələr" },
  { id: "formalar", label: "Forma elementləri" },
  { id: "statuslar", label: "Statuslar" },
  { id: "kartlar", label: "Kartlar" },
  { id: "veziyyetler", label: "Vəziyyətlər" },
  { id: "ortuler", label: "Örtülər" },
];

function Section({ id, title, description, children }: { id: string; title: string; description: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-32 border-b py-12 last:border-0">
      <h2 className="font-display text-2xl font-semibold">{title}</h2>
      <p className="mt-1 max-w-2xl text-charcoal-600">{description}</p>
      <div className="mt-8">{children}</div>
    </section>
  );
}

export function DesignSystemShowcase() {
  const [loading, setLoading] = React.useState(false);
  const [state, setState] = React.useState<"loading" | "empty" | "error" | "success">("loading");
  const [age, setAge] = React.useState([18, 48]);
  const [email, setEmail] = React.useState("valideyn@");
  const emailErr = email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? "Düzgün e-poçt ünvanı daxil edin" : undefined;

  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); toast.success(`${text} kopyalandı`); } catch { toast.error("Kopyalamaq alınmadı"); }
  };

  return (
    <div className="container-page pb-20">
      <header className="pt-12 pb-8">
        <Badge variant="sage">v2 · Presora</Badge>
        <h1 className="mt-3 font-display text-4xl font-semibold tracking-[-0.03em] text-navy-800 sm:text-5xl">Presora dizayn sistemi</h1>
        <p className="mt-2 text-[13px] font-medium tracking-[0.12em] text-amber-600 uppercase">Early Education. Better Managed.</p>
        <p className="mt-3 max-w-2xl text-lg text-charcoal-600">Bazar, idarə paneli və valideyn portalı üçün ortaq tokenlər və komponentlər. Hər şey burada canlıdır — düymələr, formalar və örtülər real komponentlərdir.</p>
      </header>
      <SectionNav items={SECTIONS} />

      <Section id="reng" title="Rəng" description="Altı palitra. Səth temaları (bazar, panel, portal) yalnız semantik dəyişənləri dəyişir. Rəngə toxunun — HEX kopyalanır. Kontrast ağ/kömür mətnə qarşı WCAG nisbətidir.">
        <div className="space-y-8">
          {Object.entries(SCALES).map(([name, swatches]) => (
            <div key={name}>
              <div className="mb-3 flex items-baseline gap-3"><h3 className="font-display text-lg font-semibold capitalize">{name}</h3><span className="text-sm text-charcoal-500">{ROLES[name]}</span></div>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-11">
                {swatches.map(([step, hex]) => {
                  const onWhite = contrast(hex, "#ffffff");
                  const onDark = contrast(hex, "#202b30");
                  const best = onWhite >= onDark ? { fg: "#ffffff", r: onWhite } : { fg: "#202b30", r: onDark };
                  return (
                    <button key={step} type="button" onClick={() => copy(hex)} className="group cursor-pointer overflow-hidden rounded-md border text-left transition-shadow hover:shadow-md" aria-label={`${name}-${step} ${hex} kopyala`}>
                      <span className="flex h-16 items-end p-2 text-[11px] font-semibold" style={{ background: hex, color: best.fg }}>{best.r >= 4.5 ? "AA" : best.r >= 3 ? "AA böyük" : ""}</span>
                      <span className="block p-2"><span className="block text-xs font-semibold">{step}</span><span className="block font-mono text-[10px] text-charcoal-500 uppercase">{hex}</span></span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <div>
            <h3 className="mb-3 font-display text-lg font-semibold">Status</h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {([["Uğur", "bg-success-50 text-success-700"], ["Xəbərdarlıq", "bg-warning-50 text-warning-700"], ["Təhlükə", "bg-danger-50 text-danger-700"], ["Məlumat", "bg-info-50 text-info-700"]] as const).map(([l, c]) => <div key={l} className={cn("rounded-md p-4 text-sm font-semibold", c)}>{l}</div>)}
            </div>
            <p className="mt-3 text-sm text-charcoal-500">Status heç vaxt yalnız rənglə ifadə edilmir: hər zaman ikon + mətn.</p>
          </div>
        </div>
      </Section>

      <Section id="tipografiya" title="Tipoqrafiya" description="Başlıqlar Manrope, mətn Inter. Hər iki şrift Azərbaycan (ə, ğ, ı, ö, ü, ç, ş) və kiril hərflərini dəstəkləyir. Rəqəmlər cədvəllərdə tabular.">
        <div className="space-y-5">
          {[
            ["Display · Manrope 600 · 48", "font-display text-5xl font-semibold tracking-[-0.035em] text-navy-800", "Uşağınız üçün doğru bağça"],
            ["H1 · Manrope 600 · 30", "font-display text-[30px] font-semibold tracking-[-0.025em] text-navy-800", "Günəbaxan Bağça"],
            ["H2 · Manrope 600 · 24", "font-display text-2xl font-semibold text-navy-800", "Təhsil proqramları"],
            ["H3 · Manrope 600 · 18", "font-display text-lg font-semibold", "Gündəlik rejim"],
            ["Body · Inter 400 · 16", "text-base", "Ərizə, ödəniş və gündəlik — hamısı bir yerdə. Şəffaf qiymətlər, təsdiqlənmiş məlumat."],
            ["Small · Inter 400 · 14", "text-sm text-charcoal-600", "Son yenilənmə: 9 dekabr 2026"],
            ["Caption · Inter 600 · 12", "text-xs font-semibold tracking-[0.12em] text-amber-600 uppercase", "Bütün filiallar"],
            ["Tabular · Inter 600", "font-semibold tabular text-lg", `${formatMoney(2637000)} · ${formatMoney(27550)} · 08:42`],
          ].map(([meta, cls, text]) => (
            <div key={meta} className="grid gap-1 border-b pb-5 last:border-0 sm:grid-cols-[220px_1fr] sm:items-baseline">
              <span className="text-xs font-medium text-charcoal-500">{meta}</span>
              <span className={cls}>{text}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section id="forma" title="Forma və kölgə" description="Radiuslar komponent ölçüsünə görə böyüyür. Kölgələr isti tonludur və yalnız qaldırılmış səthlərdə istifadə olunur.">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="flex flex-wrap items-end gap-4">
            {[["xs", "4", "rounded-xs"], ["sm", "6", "rounded-sm"], ["md", "10", "rounded-md"], ["lg", "14", "rounded-lg"], ["xl", "20", "rounded-xl"], ["2xl", "28", "rounded-2xl"]].map(([n, px, c]) => (
              <div key={n} className="text-center"><div className={cn("size-16 border-2 border-forest-600 bg-forest-50", c)} /><p className="mt-2 text-xs font-semibold">{n}</p><p className="text-[11px] text-charcoal-500">{px}px</p></div>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {["shadow-xs", "shadow-sm", "shadow-md", "shadow-lg"].map((s) => <div key={s} className={cn("flex h-20 items-center justify-center rounded-lg bg-card text-xs font-semibold", s)}>{s.replace("shadow-", "")}</div>)}
          </div>
        </div>
      </Section>

      <Section id="duymeler" title="Düymələr" description="Bir ekranda bir əsas düymə. Dağıdıcı əməliyyatlar təsdiq və ya geri alma tələb edir. Yükləmə zamanı düymə bloklanır və mətn dəyişir.">
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => toast.success("Əsas əməliyyat icra edildi")}>Əsas</Button>
            <Button variant="secondary" onClick={() => toast("İkinci dərəcəli əməliyyat")}>İkinci dərəcəli</Button>
            <Button variant="outline" onClick={() => toast("Kontur düymə")}>Kontur</Button>
            <Button variant="ghost" onClick={() => toast("Şəffaf düymə")}>Şəffaf</Button>
            <Button variant="accent" onClick={() => toast("Vurğu düyməsi — nadir istifadə")}>Vurğu</Button>
            <Button variant="link" onClick={() => toast("Link üslubu")}>Link</Button>
            <Button variant="destructive" onClick={() => toast("Silindi", { action: { label: "Geri al", onClick: () => toast.success("Bərpa edildi") } })}><Trash2 /> Sil</Button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" onClick={() => toast("Kiçik")}>Kiçik</Button>
            <Button size="md" onClick={() => toast("Orta")}>Orta</Button>
            <Button size="lg" onClick={() => toast("Böyük")}>Böyük</Button>
            <Tooltip><TooltipTrigger asChild><Button size="icon" variant="outline" aria-label="Əlavə et" onClick={() => toast("İkon düymə")}><Plus /></Button></TooltipTrigger><TooltipContent>İkon düymələrin həmişə etiketi var</TooltipContent></Tooltip>
            <Button disabled>Deaktiv</Button>
            <Button onClick={() => { setLoading(true); setTimeout(() => { setLoading(false); toast.success("Yadda saxlanıldı"); }, 1400); }} disabled={loading}>
              {loading ? <><Loader2 className="animate-spin" /> Saxlanılır…</> : <><Check /> Yadda saxla</>}
            </Button>
          </div>
        </div>
      </Section>

      <Section id="formalar" title="Forma elementləri" description="Etiket həmişə görünür. Xəta mesajı sahənin altında və nə etməli olduğunu deyir. Bütün elementlər klaviatura ilə idarə olunur.">
        <div className="grid gap-8 lg:grid-cols-2">
          <div className="space-y-4">
            <Field id="ds-name" label="Uşağın adı" hint="Sənəddə olduğu kimi"><Input id="ds-name" defaultValue="Leyla" /></Field>
            <Field id="ds-email" label="E-poçt" error={emailErr}><Input id="ds-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!emailErr} /></Field>
            <Field id="ds-city" label="Şəhər">
              <Select defaultValue="baki"><SelectTrigger id="ds-city"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="baki">Bakı</SelectItem><SelectItem value="sumqayit">Sumqayıt</SelectItem><SelectItem value="gence">Gəncə</SelectItem></SelectContent></Select>
            </Field>
            <SearchInput value="" onChange={(v) => v && toast(`Axtarış: ${v}`)} placeholder="Axtarış sahəsi…" />
          </div>
          <div className="space-y-5">
            <div className="flex items-center gap-2"><Checkbox id="ds-c1" defaultChecked /><Label htmlFor="ds-c1">Məlumatlarımın emalına razıyam</Label></div>
            <div className="flex items-center justify-between rounded-lg border p-3"><Label htmlFor="ds-s1">E-poçt bildirişləri</Label><Switch id="ds-s1" defaultChecked onCheckedChange={(v) => toast(v ? "Aktiv edildi" : "Söndürüldü")} /></div>
            <RadioGroup defaultValue="full" className="grid gap-2">
              {([["full", "Tam gün"], ["half", "Yarım gün"]] as const).map(([v, l]) => <div key={v} className="flex items-center gap-2"><RadioGroupItem id={`ds-r-${v}`} value={v} /><Label htmlFor={`ds-r-${v}`}>{l}</Label></div>)}
            </RadioGroup>
            <div>
              <div className="mb-3 flex justify-between text-sm"><Label>Yaş aralığı</Label><span className="font-semibold tabular">{(age[0]! / 12).toFixed(1).replace(".", ",")}–{(age[1]! / 12).toFixed(1).replace(".", ",")} yaş</span></div>
              <Slider value={age} onValueChange={setAge} min={12} max={84} step={6} thumbLabels={["Minimum yaş", "Maksimum yaş"]} />
            </div>
            <Progress value={68} />
          </div>
        </div>
      </Section>

      <Section id="statuslar" title="Statuslar" description="Bütün status mətnləri bir mənbədən gəlir. Maliyyə lüğəti sabitdir: təsdiqlənməmiş ödəniş heç vaxt “ödənilib” kimi göstərilmir.">
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">{(["paid", "partially_paid", "open", "overdue", "draft", "pending_confirmation", "confirmed", "rejected", "voided"] as StatusKey[]).map((s) => <StatusBadge key={s} status={s} />)}</div>
          <div className="flex flex-wrap gap-2">{(["present", "late", "absent", "excused"] as StatusKey[]).map((s) => <StatusBadge key={s} status={s} />)}</div>
          <div className="flex flex-wrap gap-2">{(["neutral", "brand", "sage", "amber", "success", "warning", "danger", "info", "outline", "demo"] as const).map((v) => <Badge key={v} variant={v}>{v}</Badge>)}</div>
          <Rating value={4.6} />
        </div>
      </Section>

      <Section id="kartlar" title="Kartlar" description="Bazar kartı, KPI kartı və məzmun kartı. KPI kartları həmişə əsas siyahıya aparır — “ölü” rəqəm yoxdur.">
        <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
          <ListingCard k={{ id: "sample", slug: "demo-a-main", name: "DEMO — Nümunə bağça", headline: "Kartın görünüşü üçün nümunə", city: "Bakı", district: "Nəsimi", ageMinMonths: 24, ageMaxMonths: 72, priceFromMinor: 40000, priceToMinor: null, pricePeriod: "monthly", languages: ["az", "en"], approaches: ["Oyun əsaslı"], ratingAvg: null, ratingCount: 0, availability: "available", isDemo: true, coverPath: null }} />
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <StatCard icon={Baby} label="Aktiv uşaqlar" value={48} hint="68 yerlik tutum · 71% dolu"><Progress value={71} className="mt-3 h-1.5" /></StatCard>
              <StatCard icon={Bell} label="Təsdiq gözləyən" value={3} delta="+1" deltaTone="up" hint="Bu gün" onClick={() => toast("KPI kartı klikləndi — siyahıya keçid")} />
            </div>
            <Card>
              <CardHeader><div><CardTitle>Məzmun kartı</CardTitle><CardDescription>Başlıq, təsvir və hərəkət</CardDescription></div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild><Button variant="ghost" size="sm">Əməliyyatlar</Button></DropdownMenuTrigger>
                  <DropdownMenuContent>
                    <DropdownMenuItem onSelect={() => copy("Presora")}><Copy /> Kopyala</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => toast.success("CSV hazırlandı")}><Download /> İxrac</DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem destructive onSelect={() => toast("Silindi")}><Trash2 /> Sil</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </CardHeader>
              <CardContent className="pt-3 text-sm text-charcoal-600">Kartlar arasında boşluq 16–20px, daxili boşluq 20–24px. Səth temaları kartın fonunu dəyişmir.</CardContent>
            </Card>
          </div>
        </div>
      </Section>

      <Section id="veziyyetler" title="Vəziyyətlər" description="Hər məlumat bloku dörd vəziyyətə malikdir. Aşağıda dəyişdirin.">
        <Tabs value={state} onValueChange={(v) => setState(v as typeof state)}>
          <TabsList>
            <TabsTrigger value="loading">Yüklənir</TabsTrigger>
            <TabsTrigger value="empty">Boş</TabsTrigger>
            <TabsTrigger value="error">Xəta</TabsTrigger>
            <TabsTrigger value="success">Uğur</TabsTrigger>
          </TabsList>
          <div className="mt-5 min-h-64 rounded-xl border bg-card p-5">
            <TabsContent value="loading" className="space-y-3"><Skeleton className="h-5 w-48" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-5/6" /><div className="grid grid-cols-3 gap-3 pt-2"><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" /></div></TabsContent>
            <TabsContent value="empty"><EmptyState icon={Inbox} title="Hələ müraciət yoxdur" description="Profiliniz dərc edildikdən sonra valideyn sorğuları burada görünəcək." action={<Button onClick={() => toast("Profil redaktoru açılır (nümayiş)")}>Profili tamamla</Button>} /></TabsContent>
            <TabsContent value="error"><ErrorState onRetry={() => { setState("loading"); setTimeout(() => setState("success"), 1000); }} reference="DEMO-4F2A" /></TabsContent>
            <TabsContent value="success">
              <div className="flex flex-col items-center py-10 text-center">
                <span className="flex size-12 items-center justify-center rounded-full bg-success-50 text-success-700"><Check className="size-6" /></span>
                <p className="mt-4 font-display text-lg font-semibold">Müraciətiniz göndərildi</p>
                <p className="mt-1 max-w-sm text-charcoal-600">Bağça adətən 1–2 iş günü ərzində cavab verir. Nə baş verdiyini və növbəti addımı həmişə deyirik.</p>
                <Button variant="outline" className="mt-5" onClick={() => setState("loading")}>Yenidən başla</Button>
              </div>
            </TabsContent>
          </div>
        </Tabs>
      </Section>

      <Section id="ortuler" title="Örtülər" description="Dialoq qısa qərarlar üçün, yan panel kontekstli təfərrüat üçün, bildiriş (toast) nəticə və geri alma üçün.">
        <div className="flex flex-wrap gap-3">
          <Dialog>
            <DialogTrigger asChild><Button variant="outline">Dialoq aç</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Ödənişi təsdiqlə</DialogTitle><DialogDescription>Təsdiq qəbz nömrəsi yaradır və geri alınmır — yalnız ləğv qeydi ilə düzəldilir.</DialogDescription></DialogHeader>
              <DialogFooter>
                <DialogTriggerClose label="Ləğv et" variant="outline" />
                <DialogTriggerClose label="Təsdiqlə" onClick={() => toast.success("Ödəniş təsdiqləndi · 275 ₼")} />
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Sheet>
            <SheetTrigger asChild><Button variant="outline">Yan panel aç</Button></SheetTrigger>
            <SheetContent>
              <SheetHeader><SheetTitle>Leyla Məmmədova</SheetTitle><SheetDescription>Kəpənəklər · 3 yaş 11 ay</SheetDescription></SheetHeader>
              <SheetBody><Accordion type="single" collapsible defaultValue="a"><AccordionItem value="a"><AccordionTrigger>Valideyn</AccordionTrigger><AccordionContent>Aynur Məmmədova · +994 55 110 20 30</AccordionContent></AccordionItem><AccordionItem value="b"><AccordionTrigger>Sağlamlıq</AccordionTrigger><AccordionContent>Allergiya: fındıq</AccordionContent></AccordionItem></Accordion></SheetBody>
              <SheetFooter><SheetCloseButton /></SheetFooter>
            </SheetContent>
          </Sheet>
          <Button variant="outline" onClick={() => toast.success("Uğurlu əməliyyat", { description: "Təsvir mətni ilə" })}>Uğur bildirişi</Button>
          <Button variant="outline" onClick={() => toast.error("Xəta baş verdi", { description: "Nə etməli olduğunu deyin" })}>Xəta bildirişi</Button>
          <Button variant="outline" onClick={() => toast("Uşaq ayrılmış kimi qeyd edildi", { action: { label: "Geri al", onClick: () => toast.success("Geri alındı") } })}>Geri alma ilə</Button>
          <Button variant="outline" onClick={() => { const id = toast.loading("Hesabat hazırlanır…"); setTimeout(() => toast.success("Hesabat hazırdır", { id }), 1400); }}><Search /> Yüklənmə bildirişi</Button>
        </div>
      </Section>
    </div>
  );
}

function DialogTriggerClose({ label, variant, onClick }: { label: string; variant?: "outline"; onClick?: () => void }) {
  return <DialogClose asChild><Button variant={variant} onClick={onClick}>{label}</Button></DialogClose>;
}
function SheetCloseButton() {
  return <SheetClose asChild><Button className="w-full">Bağla</Button></SheetClose>;
}
