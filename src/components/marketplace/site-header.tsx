"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, Check, Globe, Menu } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

const nav = [
  { href: "/bagcalar", label: "Bağçalar" },
  { href: "/#nece-isleyir", label: "Necə işləyir?" },
  { href: "/platforma", label: "Platforma" },
  { href: "/elaqe", label: "Əlaqə" },
];

export function LanguageMenu({ inverted = false }: { inverted?: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className={cn("gap-1.5 text-[13px] font-medium", inverted && "text-white hover:bg-white/10")} aria-label="AZ — interfeys dili">
          <Globe className="size-4" /> AZ
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-52">
        <DropdownMenuLabel>İnterfeys dili</DropdownMenuLabel>
        <DropdownMenuItem>
          Azərbaycan <Check className="ml-auto !text-forest-700" />
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled>Русский <span className="ml-auto text-[11px]">tezliklə</span></DropdownMenuItem>
        <DropdownMenuItem disabled>English <span className="ml-auto text-[11px]">tezliklə</span></DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function SiteHeader({ account }: { account: { href: string; label: string } | null }) {
  const pathname = usePathname();
  const [scrolled, setScrolled] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  const [lastPath, setLastPath] = React.useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(false);
  }

  const isActive = (href: string) => (href.startsWith("/#") ? false : href === "/bagcalar" ? pathname.startsWith("/bagcalar") : pathname === href);

  return (
    <header
      className={cn(
        "sticky top-0 z-40 border-b transition-[background-color,border-color,box-shadow] duration-300",
        scrolled ? "border-ivory-300 bg-white/90 shadow-xs backdrop-blur-md" : "border-transparent bg-background",
      )}
    >
      <div className="container-page grid h-16 grid-cols-[auto_1fr_auto] items-center gap-6">
        <Logo />
        <nav aria-label="Əsas naviqasiya" className="hidden items-center justify-center gap-0.5 lg:flex">
          {nav.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={isActive(n.href) ? "page" : undefined}
              className={cn(
                "relative rounded-md px-3.5 py-2 text-[14px] font-medium text-charcoal-600 transition-colors hover:text-navy-800",
                isActive(n.href) && "text-navy-800 after:absolute after:inset-x-3.5 after:-bottom-[13px] after:h-px after:bg-navy-800",
              )}
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="col-start-3 flex items-center gap-1">
          <div className="hidden items-center gap-1 md:flex">
            <LanguageMenu />
            <Button asChild variant="ghost" size="sm" className="text-[13px] font-medium">
              <Link href="/platforma">Bağçalar üçün</Link>
            </Button>
            {account ? (
              <Button asChild size="sm" className="ml-1 h-9 px-4"><Link href={account.href}>{account.label}</Link></Button>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm" className="text-[13px] font-medium"><Link href="/giris">Daxil ol</Link></Button>
                <Button asChild size="sm" className="ml-1 h-9 px-4"><Link href="/qeydiyyat">Qeydiyyat</Link></Button>
              </>
            )}
          </div>
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Menyunu aç">
                <Menu className="size-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="sm:max-w-sm">
              <SheetTitle className="sr-only">Menyu</SheetTitle>
              <div className="flex h-16 items-center border-b px-6"><Logo /></div>
              <nav className="flex flex-col p-3" aria-label="Mobil naviqasiya">
                {nav.map((n) => (
                  <Link
                    key={n.href}
                    href={n.href}
                    onClick={() => setOpen(false)}
                    className="flex items-center justify-between rounded-md px-3 py-3.5 text-[16px] font-medium text-charcoal-900 hover:bg-ivory-100"
                  >
                    {n.label} <ArrowRight className="size-4 text-charcoal-400" />
                  </Link>
                ))}
              </nav>
              <div className="mt-auto space-y-2 border-t p-6">
                {account ? (
                  <Button asChild className="w-full" size="lg"><Link href={account.href}>{account.label}</Link></Button>
                ) : (
                  <>
                    <Button asChild className="w-full" size="lg"><Link href="/qeydiyyat">Qeydiyyat</Link></Button>
                    <Button asChild variant="outline" className="w-full" size="lg"><Link href="/giris">Daxil ol</Link></Button>
                  </>
                )}
                <Button asChild variant="outline" className="w-full" size="lg"><Link href="/platforma">Bağçalar üçün</Link></Button>
                <div className="flex justify-center pt-2"><LanguageMenu /></div>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
