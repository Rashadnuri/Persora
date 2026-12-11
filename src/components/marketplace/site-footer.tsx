import Link from "next/link";
import { BRAND, Logo } from "@/components/brand/logo";
import { LanguageMenu } from "@/components/marketplace/site-header";

const cols = [
  {
    title: "Valideynlər",
    links: [
      { href: "/bagcalar", label: "Bağça axtarışı" },
      { href: "/#nece-isleyir", label: "Necə işləyir?" },
      { href: "/valideyn", label: "Valideyn kabineti" },
      { href: "/suallar", label: "Tez-tez verilən suallar" },
    ],
  },
  {
    title: "Bağçalar",
    links: [
      { href: "/platforma", label: "Platforma" },
      { href: "/qosul", label: "Bağçanı qeydiyyatdan keçirin" },
      { href: "/elaqe?role=kindergarten", label: "Qoşulma müraciəti" },
    ],
  },
  {
    title: "Şəhərlər",
    links: [
      { href: "/bagcalar?city=baki", label: "Bakı" },
      { href: "/bagcalar?city=sumqayit", label: "Sumqayıt" },
      { href: "/bagcalar?city=gence", label: "Gəncə" },
    ],
  },
  {
    title: "Şirkət",
    links: [
      { href: "/elaqe", label: "Əlaqə" },
      { href: "/#etibar", label: "Yoxlama prinsipləri" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="bg-navy-800 text-navy-100">
      <div className="container-page grid gap-12 py-16 lg:grid-cols-[1.3fr_2fr]">
        <div className="space-y-5">
          <Logo inverted />
          <p className="max-w-xs text-[14px] leading-relaxed text-navy-200">
            {BRAND.tagline}
            <br />
            Özəl bağçalar, ailələr və pedaqoqlar üçün vahid platforma.
          </p>
          <div className="-ml-2.5 [&_button]:text-navy-100 [&_button:hover]:bg-white/10">
            <LanguageMenu inverted />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-10 sm:grid-cols-4">
          {cols.map((c) => (
            <div key={c.title}>
              <h2 className="mb-4 text-[12px] font-semibold tracking-[0.12em] text-navy-300 uppercase">{c.title}</h2>
              <ul className="space-y-3">
                {c.links.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className="inline-flex min-h-6 items-center text-[14px] text-navy-100 transition-colors hover:text-white">
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="container-page flex flex-col gap-2 py-6 text-[12px] text-navy-300 sm:flex-row sm:justify-between">
          <span>© 2026 Presora. “Demo” nişanlı profillər nümunə məlumatlardır və real bağçaları təmsil etmir.</span>
          <span>&quot;Təsdiqlənmiş&quot; nişanı lisenziya və ya sertifikat demək deyil.</span>
        </div>
      </div>
    </footer>
  );
}
