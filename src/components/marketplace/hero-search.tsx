import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Reference } from "@/server/queries/marketplace";

function Field({ label, name, children, className }: { label: string; name: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("flex min-w-0 flex-col gap-0.5 px-4 py-2.5 transition-colors hover:bg-ivory-50", className)}>
      <span className="truncate text-[11px] font-medium tracking-[0.06em] text-charcoal-500 uppercase">{label}</span>
      <select name={name} defaultValue="" className="h-7 w-full cursor-pointer bg-transparent text-[15px] font-medium text-navy-800 outline-none">
        {children}
      </select>
    </label>
  );
}

/** Hero search: a plain GET form to /bagcalar using the same URL filters as the results page. */
export function HeroSearch({ reference, className }: { reference: Reference; className?: string }) {
  return (
    <form action="/bagcalar" method="get" role="search" aria-label="Bağça axtarışı" className={cn("overflow-hidden rounded-lg border border-ivory-300 bg-white shadow-md", className)}>
      <div className="grid grid-cols-2 sm:grid-cols-4 [&>*]:border-ivory-300">
        <Field label="Şəhər" name="city" className="border-r border-b sm:border-b-0">
          <option value="">Hamısı</option>
          {reference.cities.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
        </Field>
        <Field label="Yaş" name="age" className="border-b sm:border-r sm:border-b-0">
          <option value="">İstənilən</option>
          {[1, 2, 3, 4, 5, 6].map((y) => <option key={y} value={y}>{y} yaş</option>)}
        </Field>
        <Field label="Tədris dili" name="lang" className="border-r">
          <option value="">İstənilən</option>
          {reference.languages.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
        </Field>
        <Field label="Yanaşma" name="approach">
          <option value="">İstənilən</option>
          {reference.approaches.map((a) => <option key={a.slug} value={a.slug}>{a.name}</option>)}
        </Field>
      </div>
      <div className="border-t border-ivory-300 p-2">
        <Button type="submit" size="lg" className="w-full"><Search className="size-4" /> Bağçaları kəşf et</Button>
      </div>
    </form>
  );
}
