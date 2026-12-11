import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChartNoAxesColumn,
  ClipboardCheck,
  Lock,
  MessagesSquare,
  Receipt,
  Settings2,
  ShieldCheck,
  Store,
  UsersRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { SectionHeading, Eyebrow } from "@/components/patterns/page-header";

export const metadata: Metadata = {
  title: "Platforma — bağça idarəetməsi",
  description: "Presora: uşaqlar, qruplar, davamiyyət, dərslər, maliyyə qeydləri və valideyn ünsiyyəti üçün bağça idarəetmə platforması.",
};

const modules = [
  { Icon: UsersRound, t: "Uşaqlar və ailələr", d: "Uşaq profili, valideynlərin bağlanması və icazələri, müraciətdən qəbula qədər status." },
  { Icon: CalendarDays, t: "Qruplar və dərslər", d: "Tutum, müəllim təyinatı, dərs planları və gündəlik hesabatlar." },
  { Icon: ClipboardCheck, t: "Davamiyyət", d: "Qrup üzrə yoxlama və gəliş-gediş vaxtları; valideynə avtomatik bildiriş." },
  { Icon: Receipt, t: "Maliyyə qeydləri", d: "Hesab-faktura, qismən ödəniş, valideynin bildirdiyi ödənişlərin təsdiq növbəsi və qəbz nömrələri." },
  { Icon: ChartNoAxesColumn, t: "Göstəricilər", d: "Davamiyyət, doluluq, borclar və ödənişlər üzrə göstəricilər — canlı qeydlərdən." },
  { Icon: Settings2, t: "Rollar və filiallar", d: "Sahib, filial müdiri, mühasib, müəllim — hər rol yalnız ona lazım olanı görür." },
];

const principles = [
  { Icon: Lock, t: "Tenant izolyasiyası", d: "Hər bağçanın məlumatı ayrıca saxlanılır; giriş rol və filial səviyyəsində yoxlanılır." },
  { Icon: ShieldCheck, t: "Ödəniş dürüstlüyü", d: "Platforma pul qəbul etmir. Ödəniş yalnız əməkdaş təsdiqlədikdən sonra \"ödənilib\" sayılır." },
  { Icon: Store, t: "Bazarla inteqrasiya", d: "İctimai profil, müraciətlər və ziyarət sorğuları idarəetmə panelinə birbaşa düşür." },
  { Icon: MessagesSquare, t: "Bir ünsiyyət kanalı", d: "Elanlar, mesajlar, gündəlik hesabatlar — valideyn kabinetində eyni yerdə." },
];

export default function PlatformPage() {
  return (
    <>
      <section className="border-b border-ivory-300">
        <div className="container-page py-16 md:py-24">
          <div className="max-w-3xl">
            <Eyebrow accent>Presora platforması</Eyebrow>
            <h1 className="mt-5 font-display text-[36px] leading-[1.08] font-semibold tracking-[-0.035em] text-navy-800 sm:text-[48px]">
              Erkən təhsil. Daha yaxşı idarəetmə.
            </h1>
            <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-charcoal-500">
              Özəl bağçalar üçün idarəetmə sistemi: gündəlik əməliyyatlar, maliyyə qeydləri və ailələrlə ünsiyyət bir platformada, bazardakı profilinizlə birlikdə.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg"><Link href="/qosul">Bağçanı qeydiyyatdan keçir <ArrowRight /></Link></Button>
              <Button asChild size="lg" variant="outline"><Link href="/elaqe?role=kindergarten">Sualınız var?</Link></Button>
            </div>
          </div>
        </div>
      </section>

      <section className="container-page py-20 md:py-28">
        <SectionHeading eyebrow="Modullar" title="Bağçanın gündəlik işi üçün hər şey" description="Qeydiyyatdan və platforma yoxlamasından sonra bütün modullar bağçanızın panelində açılır." />
        <ul className="mt-12 grid gap-px overflow-hidden rounded-lg border border-ivory-300 bg-ivory-300 sm:grid-cols-2 lg:grid-cols-3">
          {modules.map(({ Icon, t, d }) => (
            <li key={t} className="flex h-full flex-col bg-white p-7">
              <Icon className="size-5 text-forest-700" aria-hidden />
              <h2 className="mt-6 font-display text-[17px] font-semibold text-navy-800">{t}</h2>
              <p className="mt-2 flex-1 text-[14px] leading-relaxed text-charcoal-500">{d}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="border-y border-ivory-300 bg-white">
        <div className="container-page grid items-center gap-14 py-20 md:py-28 lg:grid-cols-2 lg:gap-20">
          <div>
            <SectionHeading
              eyebrow="Valideyn kabineti"
              title="Ailələr üçün ayrıca, sadə interfeys"
              description="Valideynlər gündəlik hesabatları, davamiyyəti, menyunu, inkişaf qeydlərini və hesab-fakturaları telefonda görür. Ödənişi bildirdikdə o, sizin təsdiq növbənizə düşür."
            />
            <Button asChild variant="outline" className="mt-8"><Link href="/qeydiyyat">Valideyn hesabı yaradın <ArrowRight /></Link></Button>
          </div>
          <ul className="grid gap-3 rounded-xl bg-ivory-200 p-8 text-[14px] text-charcoal-700 sm:p-10">
            {["Davamiyyət: gəliş və gediş vaxtları", "Dərc olunmuş gündəlik hesabatlar", "İnkişaf müşahidələri", "Hesab-fakturalar, təsdiqlənmiş ödənişlər və qalıq borc", "Müəllimlə yazışma və elanlar", "İcazələrinizə uyğun bildirişlər"].map((x) => (
              <li key={x} className="flex items-start gap-2.5"><ClipboardCheck className="mt-0.5 size-4 shrink-0 text-forest-700" aria-hidden />{x}</li>
            ))}
          </ul>
        </div>
      </section>

      <section className="container-page py-20 md:py-28">
        <SectionHeading eyebrow="Prinsiplər" title="Etibar üçün qurulub" />
        <dl className="mt-12 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
          {principles.map(({ Icon, t, d }) => (
            <div key={t} className="border-t border-ivory-300 pt-6">
              <dt className="flex items-center gap-2.5 font-display text-[16px] font-semibold text-navy-800"><Icon className="size-4.5 text-forest-700" aria-hidden /> {t}</dt>
              <dd className="mt-2.5 text-[14px] leading-relaxed text-charcoal-500">{d}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-16 flex flex-col items-start justify-between gap-6 rounded-xl bg-navy-800 p-8 text-white md:flex-row md:items-center md:p-12">
          <div>
            <h2 className="font-display text-[24px] font-semibold tracking-[-0.02em] md:text-[28px]">Bağçanızı Presora-ya qoşun</h2>
            <p className="mt-2 max-w-lg text-[15px] text-navy-200">Hesab yaradın, bağçanızı əlavə edin və sənədləri yoxlamaya göndərin. Təsdiqdən sonra profiliniz axtarışda görünür.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild variant="inverse" size="lg"><Link href="/qosul">Qeydiyyatdan keç</Link></Button>
            <Button asChild size="lg" className="border border-white/20 bg-transparent text-white hover:bg-white/10"><Link href="/suallar">Suallar <BookOpen /></Link></Button>
          </div>
        </div>
      </section>
    </>
  );
}
