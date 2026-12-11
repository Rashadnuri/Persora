import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Bell,
  CalendarCheck,
  ChartNoAxesColumn,
  ClipboardCheck,
  FileText,
  LineChart,
  MessagesSquare,
  Receipt,
  Scale,
  Search,
  ShieldCheck,
  Sprout,
  Star,
  Utensils,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { SectionHeading, Eyebrow } from "@/components/patterns/page-header";
import { Photo } from "@/components/patterns/photo";
import { HeroSearch } from "@/components/marketplace/hero-search";
import { ListingCard } from "@/components/marketplace/listing-card";
import { sitePhoto } from "@/lib/media";
import { publicDb } from "@/server/auth/viewer";
import { getReference, searchListings } from "@/server/queries/marketplace";

export const dynamic = "force-dynamic";
const heroPhoto = sitePhoto("hero", "Gün işığı düşən müasir bağça sinif otağı");
const parentsPhoto = sitePhoto("parents", "Valideyn uşağını bağçadan götürür");

const why = [
  { Icon: Scale, title: "Müqayisə üçün eyni struktur", text: "Hər profildə yaş qrupları, tədris dili, proqramlar, qiymət və gündəlik rejim eyni ardıcıllıqla göstərilir." },
  { Icon: BadgeCheck, title: "Yoxlanılmış məlumat", text: "Təsdiqlənmiş nişanı bağçanın şəxsiyyət və əlaqə məlumatlarının platforma tərəfindən yoxlandığını bildirir." },
  { Icon: Star, title: "Yalnız real ailələrin rəyləri", text: "Rəyi yalnız bağçada uşağı qeydiyyatda olan və ya olmuş ailələr yaza bilər; rəylər moderasiyadan sonra dərc olunur." },
  { Icon: ShieldCheck, title: "Şəffaf ödəniş qeydləri", text: "Platforma pul qəbul etmir. Ödənişlər bağçaya edilir və yalnız bağça təsdiqlədikdən sonra ödənilmiş sayılır." },
];

const steps = [
  { n: "01", Icon: Search, title: "Müqayisə edin", text: "Şəhər, yaş qrupu, tədris dili və proqrama görə süzün. Profillərdə müəllimlər, rejim və qiymət detalları var." },
  { n: "02", Icon: CalendarCheck, title: "Ziyarət planlayın", text: "Uyğun vaxtı seçib müraciət göndərin. Bağça təsdiqlədikdə bildiriş alırsınız. Müraciət pulsuzdur." },
  { n: "03", Icon: Sprout, title: "Uşağınızın gününü izləyin", text: "Qeydiyyatdan sonra davamiyyət, gündəlik hesabatlar, inkişaf qeydləri və hesab-fakturalar valideyn kabinetində." },
];

const approachInfo: Record<string, string> = {
  montessori: "Hazırlanmış mühit, qarışıq yaş qrupları və uşağın öz tempində müstəqil öyrənməsi.",
  reggio: "Layihə əsaslı kəşf, uşağın sualları ətrafında qurulan mövzular və sənədləşdirmə.",
  "play-based": "Strukturlu və sərbəst oyun vasitəsilə sosial, nitq və motor bacarıqların inkişafı.",
  waldorf: "Ritmik gün, təbii materiallar, incəsənət və açıq havada uzun vaxt.",
  steam: "Elm, texnologiya, mühəndislik, incəsənət və riyaziyyat üzrə praktik məşğələlər.",
  classic: "Məktəbəqədər hazırlıq, mövzular üzrə planlı məşğələlər və müəllim rəhbərliyi.",
};

const parentFeatures = [
  { Icon: ClipboardCheck, t: "Davamiyyət və gəliş-gediş", d: "Gəliş və gediş qeydləri, hər dəfə bildirişlə." },
  { Icon: FileText, t: "Gündəlik hesabat", d: "Yemək, yuxu, məşğələlər və müəllim qeydləri." },
  { Icon: LineChart, t: "İnkişaf", d: "Sahələr üzrə müşahidələr və tövsiyələr." },
  { Icon: Utensils, t: "Menyu", d: "Uşağınızın filialının gündəlik menyusu." },
  { Icon: Receipt, t: "Hesab-fakturalar", d: "Təsdiqlənmiş ödənişlər və qəbzlər bir yerdə." },
  { Icon: Bell, t: "Mesaj və bildirişlər", d: "Müəllimlə birbaşa yazışma, elanlar." },
];

const management = [
  { Icon: ClipboardCheck, t: "Davamiyyət", d: "Qrup üzrə yoxlama, gəliş-gediş vaxtları və qeydlər." },
  { Icon: Receipt, t: "Maliyyə", d: "Hesab-faktura, qismən ödəniş, təsdiq növbəsi və qəbz." },
  { Icon: MessagesSquare, t: "Ünsiyyət", d: "Elanlar, mesajlar və bildirişlər — bir kanalda." },
  { Icon: ChartNoAxesColumn, t: "Göstəricilər", d: "Doluluq, davamiyyət və ödəniş vəziyyəti — canlı qeydlərdən." },
];

export default async function HomePage() {
  const { featured, ref, total } = await publicDb(async (tx) => {
    const reference = await getReference(tx);
    const top = await searchListings(tx, { q: "", city: "", district: "", ageMonths: null, minPrice: null, maxPrice: null, approach: [], lang: [], service: [], available: false, sort: "rating", page: 1 });
    return { featured: top.items.slice(0, 3), ref: reference, total: top.total };
  });
  const approaches = ref.approaches;
  return (
    <>
      {/* 1 · HERO */}
      <section className="border-b border-ivory-300">
        <div className="container-page grid items-center gap-12 pt-10 pb-16 md:pt-14 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16 lg:pt-16 lg:pb-24">
          <div className="max-w-xl">
            <Eyebrow accent>Azərbaycanda özəl bağçalar</Eyebrow>
            <h1 className="mt-5 font-display text-[36px] leading-[1.08] font-semibold tracking-[-0.035em] text-navy-800 sm:text-[46px] lg:text-[54px]">
              Uşağınız üçün doğru bağçanı daha rahat seçin.
            </h1>
            <p className="mt-5 text-[17px] leading-relaxed text-charcoal-500">
              Azərbaycandakı özəl bağçaları müqayisə edin, təhsil proqramları ilə tanış olun və uşağınız üçün uyğun mühiti kəşf edin.
            </p>
            <HeroSearch reference={ref} className="mt-8" />
            <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
              <Link href="/platforma" className="group inline-flex items-center gap-1.5 text-[14px] font-medium text-navy-800 hover:text-forest-700">
                Platforma ilə tanış ol <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
              <span className="text-[13px] text-charcoal-500">{total} yoxlanılmış profil · müraciət pulsuzdur</span>
            </div>
          </div>

          <div className="relative">
            {heroPhoto ? (
              <Photo photo={heroPhoto} priority sizes="(min-width: 1024px) 600px, 100vw" className="aspect-[4/3] rounded-xl sm:aspect-[5/4]" />
            ) : (
              <div className="rounded-xl bg-navy-800 p-8 text-white sm:p-10">
                <p className="text-[12px] font-medium tracking-[0.12em] text-navy-200 uppercase">Platformada</p>
                <ul className="mt-6 space-y-4 text-[15px]">
                  {steps.map((st) => <li key={st.n} className="flex gap-3"><st.Icon className="mt-0.5 size-5 shrink-0 text-amber-400" aria-hidden /><span><span className="font-semibold">{st.title}.</span> <span className="text-navy-200">{st.text}</span></span></li>)}
                </ul>
              </div>
            )}
            {heroPhoto?.credit && <p className="mt-3 text-right text-[12px] text-charcoal-500">{heroPhoto.credit}</p>}
          </div>
        </div>
      </section>

      {/* 2 · FEATURED */}
      <section className="container-page py-20 md:py-28">
        <SectionHeading
          eyebrow="Seçilmiş bağçalar"
          title="Ən yüksək qiymətləndirilən profillər"
          description="Platforma tərəfindən yoxlanılmış bağçaların dərc olunmuş profilləri."
          action={
            <Button asChild variant="outline" className="shrink-0">
              <Link href="/bagcalar">Bütün bağçalar <ArrowRight /></Link>
            </Button>
          }
        />
        {featured.length === 0 ? (
          <p className="mt-12 rounded-lg border border-dashed p-10 text-center text-charcoal-500">Hələ dərc olunmuş bağça profili yoxdur.</p>
        ) : (
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((k) => <ListingCard key={k.id} k={k} />)}
          </div>
        )}
      </section>

      {/* 3 · WHY PRESORA */}
      <section className="border-y border-ivory-300 bg-white">
        <div className="container-page grid gap-12 py-20 md:py-24 lg:grid-cols-[0.9fr_1.6fr] lg:gap-20">
          <SectionHeading
            eyebrow="Niyə Presora?"
            title="Seçim üçün lazım olan məlumat — bir yerdə və eyni formatda."
            description="Bağça seçimi ailənin ən vacib qərarlarından biridir. Presora bu qərarı şəffaf, müqayisə edilə bilən məlumatla dəstəkləyir."
          />
          <dl className="grid gap-x-10 gap-y-10 sm:grid-cols-2">
            {why.map(({ Icon, title, text }) => (
              <div key={title} className="border-t border-ivory-300 pt-6">
                <dt className="flex items-center gap-3 font-display text-[16px] font-semibold text-navy-800">
                  <Icon className="size-5 text-forest-700" aria-hidden /> {title}
                </dt>
                <dd className="mt-2.5 text-[15px] leading-relaxed text-charcoal-500">{text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* 4 · HOW IT WORKS */}
      <section id="nece-isleyir" className="container-page scroll-mt-20 py-20 md:py-28">
        <SectionHeading eyebrow="Necə işləyir?" title="Axtarışdan ilk gündəlik hesabata qədər" description="Bir platforma — həm seçim, həm də qəbuldan sonrakı gündəlik əlaqə üçün." />
        <ol className="mt-14 grid gap-px overflow-hidden rounded-lg border border-ivory-300 bg-ivory-300 md:grid-cols-3">
          {steps.map(({ n, Icon, title, text }) => (
            <li key={n} className="flex flex-col bg-white p-7 md:p-8">
              <div className="flex items-center justify-between">
                <span className="font-display text-[13px] font-semibold text-amber-600 tabular">{n}</span>
                <Icon className="size-5 text-charcoal-400" aria-hidden />
              </div>
              <h3 className="mt-10 font-display text-[20px] font-semibold tracking-[-0.01em] text-navy-800">{title}</h3>
              <p className="mt-2.5 text-[15px] leading-relaxed text-charcoal-500">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* 5 · EDUCATIONAL APPROACHES */}
      <section className="border-t border-ivory-300">
        <div className="container-page grid gap-12 py-20 md:py-28 lg:grid-cols-[0.9fr_1.6fr] lg:gap-20">
          <div className="lg:sticky lg:top-28 lg:self-start">
            <SectionHeading
              eyebrow="Təhsil yanaşmaları"
              title="Uşağınıza uyğun pedaqoji yanaşmanı tapın"
              description="Yanaşma bağçanın öz bəyanıdır. Ziyarət zamanı gündəlik praktikanı müşahidə etməyinizi tövsiyə edirik."
            />
          </div>
          <ul className="border-t border-ivory-300">
            {approaches.map((ap) => {
              const a = ap.name;
              return (
                <li key={ap.slug} className="border-b border-ivory-300">
                  <Link
                    href={`/bagcalar?approach=${encodeURIComponent(ap.slug)}`}
                    className="group grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1 py-6 transition-colors sm:grid-cols-[minmax(0,14rem)_1fr_auto]"
                  >
                    <span className="col-start-1 row-start-1 font-display text-[17px] font-semibold text-navy-800 group-hover:text-forest-700">{a}</span>
                    <span className="col-span-2 col-start-1 row-start-2 text-[14px] leading-relaxed text-charcoal-500 sm:col-span-1 sm:col-start-2 sm:row-start-1">{approachInfo[ap.slug] ?? ""}</span>
                    <span className="col-start-2 row-start-1 inline-flex items-center gap-2 text-[13px] text-charcoal-500 sm:col-start-3">
                      <span>Bağçalara bax</span>
                      <ArrowUpRight className="size-4 text-charcoal-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-forest-700" />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* 6 · PARENT EXPERIENCE */}
      <section className="border-y border-ivory-300 bg-white">
        <div className="container-page grid items-center gap-14 py-20 md:py-28 lg:grid-cols-[1fr_1fr] lg:gap-20">
          <div>
            <SectionHeading
              eyebrow="Valideyn təcrübəsi"
              title="Uşağınızın günü — sakit, aydın və təhlükəsiz"
              description="Qeydiyyatdan sonra bağça ilə bütün əlaqə bir kabinetdə: WhatsApp qruplarında itən mesajlar və kağız qəbzlər olmadan."
            />
            <ul className="mt-10 grid gap-x-8 gap-y-6 sm:grid-cols-2">
              {parentFeatures.map(({ Icon, t, d }) => (
                <li key={t} className="flex gap-3">
                  <Icon className="mt-0.5 size-[18px] shrink-0 text-forest-700" aria-hidden />
                  <div>
                    <p className="text-[15px] font-medium text-navy-800">{t}</p>
                    <p className="mt-1 text-[14px] leading-relaxed text-charcoal-500">{d}</p>
                  </div>
                </li>
              ))}
            </ul>
            <Button asChild variant="outline" className="mt-10"><Link href="/qeydiyyat">Valideyn hesabı yaradın <ArrowRight /></Link></Button>
          </div>
          <div className="relative">
            <Photo
              photo={parentsPhoto}
              sizes="(min-width: 1024px) 560px, 100vw"
              className="aspect-[4/3] rounded-xl"
              fallback={<div className="absolute inset-0 bg-ivory-200" aria-hidden />}
            >
            </Photo>
          </div>
        </div>
      </section>

      {/* 7 · KINDERGARTEN MANAGEMENT */}
      <section id="platforma" className="scroll-mt-20 bg-navy-800 text-white">
        <div className="container-page py-20 md:py-28">
          <div className="grid gap-12 lg:grid-cols-[0.85fr_1.4fr] lg:items-center lg:gap-16">
            <div>
              <Eyebrow inverted accent>Bağçalar üçün</Eyebrow>
              <h2 className="mt-3 font-display text-[30px] leading-[1.12] font-semibold tracking-[-0.025em] md:text-[38px]">Bağçanızı bir platformadan idarə edin</h2>
              <p className="mt-4 max-w-md text-[16px] leading-relaxed text-navy-200">
                Uşaqlar, qruplar, davamiyyət, dərslər və maliyyə qeydləri — bazardakı profilinizlə və valideyn kabineti ilə əlaqəli.
              </p>
              <ul className="mt-8 grid gap-5 sm:grid-cols-2">
                {management.map(({ Icon, t, d }) => (
                  <li key={t}>
                    <p className="flex items-center gap-2 text-[15px] font-medium"><Icon className="size-4 text-amber-400" aria-hidden /> {t}</p>
                    <p className="mt-1 text-[14px] leading-relaxed text-navy-200">{d}</p>
                  </li>
                ))}
              </ul>
              <div className="mt-10 flex flex-wrap gap-3">
                <Button asChild variant="inverse" size="lg"><Link href="/qosul">Bağçanı qeydiyyatdan keçir <ArrowRight /></Link></Button>
                <Button asChild size="lg" className="border border-white/20 bg-transparent text-white hover:bg-white/10"><Link href="/platforma">Platforma haqqında</Link></Button>
              </div>
            </div>
          </div>
          <p className="mt-12 flex items-start gap-2 border-t border-white/10 pt-6 text-[13px] text-navy-200">
            <Wallet className="mt-0.5 size-4 shrink-0" aria-hidden /> Presora ödəniş qəbul etmir: ödənişlər birbaşa bağçaya edilir, platforma yalnız bağçanın təsdiqlədiyi qeydləri saxlayır.
          </p>
        </div>
      </section>

      {/* 8 · TRUST & VERIFICATION */}
      <section id="etibar" className="container-page scroll-mt-20 py-20 md:py-28">
        <div className="grid gap-12 lg:grid-cols-[0.9fr_1.6fr] lg:gap-20">
          <SectionHeading
            eyebrow="Etibar və yoxlama"
            title="Nişanların nə demək olduğunu açıq deyirik"
            description="Valideynlərin etimadı dəqiq ifadələrdən başlayır. Platforma lisenziya və ya keyfiyyət sertifikatı vermir."
          />
          <div className="grid gap-px overflow-hidden rounded-lg border border-ivory-300 bg-ivory-300 sm:grid-cols-2">
            {[
              { t: "Təsdiqlənmiş profil", d: "Bağçanın qeydiyyat sənədləri və əlaqə məlumatları platforma komandası tərəfindən yoxlanılıb.", ok: true },
              { t: "Yer vəziyyəti", d: "Qrupların tutumu və aktiv qeydiyyatlardan hesablanır; bağça onu əl ilə də göstərə bilər.", ok: true },
              { t: "Valideyn rəyləri", d: "Yalnız bağçada uşağı qeydiyyatda olan və ya olmuş ailələr yaza bilər; bağça cavab verə bilər, silə bilməz.", ok: true },
              { t: "Nə demək deyil", d: "Nişan dövlət lisenziyası, akkreditasiya və ya keyfiyyət zəmanəti demək deyil.", ok: false },
            ].map((x) => (
              <div key={x.t} className="bg-white p-6 md:p-7">
                <p className="flex items-center gap-2 font-display text-[16px] font-semibold text-navy-800">
                  {x.ok ? <BadgeCheck className="size-4.5 text-forest-700" aria-hidden /> : <Scale className="size-4.5 text-amber-600" aria-hidden />} {x.t}
                </p>
                <p className="mt-2 text-[14px] leading-relaxed text-charcoal-500">{x.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 9 · FINAL CTA */}
      <section className="container-page pb-24">
        <div className="grid gap-px overflow-hidden rounded-xl border border-ivory-300 bg-ivory-300 md:grid-cols-2">
          <div className="flex flex-col bg-white p-8 md:p-12">
            <p className="text-[12px] font-semibold tracking-[0.14em] text-charcoal-500 uppercase">Valideynlər üçün</p>
            <h2 className="mt-3 font-display text-[26px] leading-tight font-semibold tracking-[-0.02em] text-navy-800 md:text-[30px]">Bağça axtarışına bu gün başlayın</h2>
            <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-charcoal-500">Profilləri müqayisə edin, sual verin və ziyarət planlayın.</p>
            <div className="mt-8"><Button asChild size="lg"><Link href="/bagcalar">Bağçaları kəşf et <ArrowRight /></Link></Button></div>
          </div>
          <div className="flex flex-col bg-ivory-50 p-8 md:p-12">
            <p className="text-[12px] font-semibold tracking-[0.14em] text-charcoal-500 uppercase">Bağçalar üçün</p>
            <h2 className="mt-3 font-display text-[26px] leading-tight font-semibold tracking-[-0.02em] text-navy-800 md:text-[30px]">Presora ilə idarəetməyə keçin</h2>
            <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-charcoal-500">Bağçanızı qeydiyyatdan keçirin və sənədləri yoxlamaya göndərin. Təsdiqdən sonra profiliniz axtarışda görünür.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg" variant="outline"><Link href="/qosul">Qeydiyyatdan keç</Link></Button>
              <Button asChild size="lg" variant="ghost"><Link href="/elaqe?role=kindergarten">Sual ver</Link></Button>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
