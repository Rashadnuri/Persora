import type { Metadata } from "next";
import Link from "next/link";
import { Eyebrow } from "@/components/patterns/page-header";
import { Button } from "@/components/ui/button";
import { FaqExplorer } from "@/components/marketplace/faq-explorer";

export const metadata: Metadata = { title: "Tez-tez verilən suallar" };

export default function FaqPage() {
  return (
    <div className="container-page max-w-4xl py-12 md:py-16">
      <Eyebrow>Suallar</Eyebrow>
      <h1 className="mt-5 font-display text-[34px] leading-[1.1] font-semibold tracking-[-0.03em] text-navy-800 md:text-[42px]">Tez-tez verilən suallar</h1>
      <p className="mt-3 max-w-2xl text-[17px] text-charcoal-600">Yoxlama, rəylər, ödənişlər və məlumatların məxfiliyi haqqında.</p>
      <div className="mt-10"><FaqExplorer /></div>
      <div className="mt-12 flex flex-col items-start justify-between gap-4 rounded-2xl bg-sage-100/70 p-6 md:flex-row md:items-center md:p-8">
        <div>
          <h2 className="font-display text-lg font-semibold text-navy-800">Cavab tapmadınız?</h2>
          <p className="text-sm text-charcoal-600">Sualınızı yazın — iş günləri ərzində cavab verəcəyik.</p>
        </div>
        <Button asChild><Link href="/elaqe">Bizə yazın</Link></Button>
      </div>
    </div>
  );
}
