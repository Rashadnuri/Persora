"use client";
import * as React from "react";
import Link from "next/link";
import { SearchX } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState } from "@/components/patterns/empty-state";
import { SearchInput } from "@/components/patterns/search-input";
import { FAQ } from "@/content/faq";
import { az_fold } from "@/lib/search";

const cats: Record<string, number[]> = { all: [0, 1, 2, 3, 4, 5], parents: [1, 3, 4], trust: [0, 3], payments: [2], kindergartens: [0, 5] };

export function FaqExplorer() {
  const [q, setQ] = React.useState("");
  const [cat, setCat] = React.useState("all");
  const items = FAQ.map((f, i) => ({ ...f, i })).filter((f) => cats[cat]!.includes(f.i) && (!q || az_fold(f.q + " " + f.a).includes(az_fold(q))));
  return (
    <Tabs value={cat} onValueChange={setCat}>
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <TabsList className="flex-wrap">
            <TabsTrigger value="all">Hamısı</TabsTrigger>
            <TabsTrigger value="parents">Valideynlər</TabsTrigger>
            <TabsTrigger value="trust">Etibar</TabsTrigger>
            <TabsTrigger value="payments">Ödənişlər</TabsTrigger>
            <TabsTrigger value="kindergartens">Bağçalar</TabsTrigger>
          </TabsList>
        <SearchInput value={q} onChange={setQ} placeholder="Sualda axtar…" className="md:w-72" />
      </div>
      <TabsContent value={cat}>
      <h2 className="sr-only">Suallar</h2>
      {items.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed bg-card">
          <EmptyState icon={SearchX} title="Uyğun sual tapılmadı" description="Başqa söz yoxlayın və ya sualınızı bizə birbaşa göndərin." action={<Button asChild><Link href="/elaqe">Sual göndər</Link></Button>} secondaryAction={<Button variant="ghost" onClick={() => { setQ(""); setCat("all"); }}>Sıfırla</Button>} />
        </div>
      ) : (
        <Accordion type="multiple" className="mt-6 rounded-xl border bg-card px-5 md:px-7">
          {items.map((f) => (
            <AccordionItem key={f.i} value={String(f.i)}>
              <AccordionTrigger>{f.q}</AccordionTrigger>
              <AccordionContent>{f.a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      )}
      </TabsContent>
    </Tabs>
  );
}
