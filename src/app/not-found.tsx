import Link from "next/link";
import { Compass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/brand/logo";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-6 text-center">
      <Logo />
      <div className="flex size-14 items-center justify-center rounded-full bg-sage-100">
        <Compass className="size-6 text-forest-700" />
      </div>
      <div className="space-y-2">
        <h1 className="font-display text-2xl font-semibold text-navy-800">Bu səhifə tapılmadı</h1>
        <p className="max-w-sm text-sm text-charcoal-600">Keçid köhnəlmiş və ya səhv yazılmış ola bilər.</p>
      </div>
      <div className="flex gap-2">
        <Button asChild><Link href="/">Ana səhifə</Link></Button>
        <Button asChild variant="outline"><Link href="/bagcalar">Bağçalara bax</Link></Button>
      </div>
    </main>
  );
}
