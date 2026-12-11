import type { Metadata } from "next";
import { Suspense } from "react";
import { Clock, Mail, MessageCircleQuestion } from "lucide-react";
import Link from "next/link";
import { Eyebrow } from "@/components/patterns/page-header";
import { ContactForm } from "@/components/marketplace/contact-form";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Əlaqə" };

export default function ContactPage() {
  return (
    <div className="container-page grid gap-12 py-12 md:py-16 lg:grid-cols-[1fr_1.3fr]">
      <div>
        <Eyebrow>Əlaqə</Eyebrow>
        <h1 className="mt-5 font-display text-[34px] leading-[1.1] font-semibold tracking-[-0.03em] text-navy-800 md:text-[42px]">Sizə necə kömək edə bilərik?</h1>
        <p className="mt-4 max-w-md text-[17px] leading-relaxed text-charcoal-600">Valideynlərin sualları, bağçaların qoşulması və ya platforma ilə bağlı təklifləriniz üçün yazın.</p>
        <ul className="mt-10 space-y-5">
          <li className="flex gap-4"><span className="flex size-10 shrink-0 items-center justify-center rounded-md border border-ivory-300 bg-white text-charcoal-600"><Mail className="size-4.5" /></span><div><p className="font-display text-sm font-semibold">E-poçt</p><p className="text-sm text-charcoal-600">salam@presora.demo</p></div></li>
          <li className="flex gap-4"><span className="flex size-10 shrink-0 items-center justify-center rounded-md border border-ivory-300 bg-white text-charcoal-600"><Clock className="size-4.5" /></span><div><p className="font-display text-sm font-semibold">Cavab müddəti</p><p className="text-sm text-charcoal-600">İş günləri, 09:00–18:00 (Bakı vaxtı)</p></div></li>
          <li className="flex gap-4"><span className="flex size-10 shrink-0 items-center justify-center rounded-md border border-ivory-300 bg-white text-charcoal-600"><MessageCircleQuestion className="size-4.5" /></span><div><p className="font-display text-sm font-semibold">Tez cavab lazımdır?</p><Link href="/suallar" className="text-sm font-semibold text-forest-700 hover:underline">Tez-tez verilən suallara baxın</Link></div></li>
        </ul>
      </div>
      <Suspense fallback={<Skeleton className="h-[520px] rounded-2xl" />}>
        <ContactForm />
      </Suspense>
    </div>
  );
}
