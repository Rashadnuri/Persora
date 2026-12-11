"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell, BookOpen, Building2, CalendarCheck, ClipboardList, CreditCard, FileCheck2, FileText, Flag, GraduationCap, Home,
  Inbox, LayoutDashboard, LogOut, Megaphone, Menu, MessageSquare, NotebookPen, ScrollText, Settings, ShieldCheck, Sprout,
  Star, Store, UserCog, Users, Wallet,
} from "lucide-react";
import { LogoMark } from "@/components/brand/logo";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

export const ICONS = {
  dashboard: LayoutDashboard, children: Users, classrooms: Building2, staff: UserCog, attendance: CalendarCheck, reports: NotebookPen,
  lessons: BookOpen, finance: Wallet, inquiries: Inbox, messages: MessageSquare, announcements: Megaphone, settings: Settings,
  home: Home, development: Sprout, invoices: CreditCard, notifications: Bell, applications: ClipboardList, verification: FileCheck2,
  organizations: Building2, reviews: Star, users: Users, flags: Flag, audit: ScrollText, subscriptions: FileText, school: GraduationCap,
  admin: ShieldCheck,
} as const;
export type IconName = keyof typeof ICONS;
export interface NavItem { href: string; label: string; icon: IconName; exact?: boolean }
export interface NavGroup { label?: string; items: NavItem[] }

function NavLinks({ groups, onNavigate }: { groups: NavGroup[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Əsas naviqasiya" className="flex flex-col gap-5">
      {groups.map((g, gi) => (
        <div key={gi}>
          {g.label && <p className="mb-1.5 px-3 text-[11px] font-semibold tracking-[0.08em] text-navy-300 uppercase">{g.label}</p>}
          <ul className="space-y-0.5">
            {g.items.map((item) => {
              const active = item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(item.href + "/");
              const Icon = ICONS[item.icon];
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative flex h-9 items-center gap-3 rounded-md px-3 text-[14px] font-medium transition-colors",
                      active ? "bg-white/[0.09] text-white" : "text-navy-100/80 hover:bg-white/[0.05] hover:text-white",
                    )}
                  >
                    {active && <span className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-r-full bg-amber-400" aria-hidden />}
                    <Icon className={cn("size-[18px] shrink-0", active ? "text-amber-400" : "text-navy-300")} aria-hidden />
                    <span className="flex-1 truncate">{item.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/** Unread notification count. Polls every 30 s and on tab focus (Supabase Realtime is not wired in this build). */
export function NotificationBell({ href }: { href: string }) {
  const [unread, setUnread] = React.useState<number | null>(null);
  React.useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch("/api/v1/me/notifications?unread=true&pageSize=1", { cache: "no-store", credentials: "same-origin" });
        if (!r.ok) return;
        const j = (await r.json()) as { meta?: { unread?: number } };
        if (alive) setUnread(j.meta?.unread ?? 0);
      } catch { /* offline: keep the last known value */ }
    };
    void load();
    const t = window.setInterval(load, 30_000);
    const onFocus = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", onFocus);
    return () => { alive = false; window.clearInterval(t); document.removeEventListener("visibilitychange", onFocus); };
  }, []);
  return (
    <Link href={href} className="relative flex size-10 items-center justify-center rounded-md text-charcoal-700 hover:bg-accent" aria-label={unread ? `Bildirişlər: ${unread} oxunmamış` : "Bildirişlər"}>
      <Bell className="size-5" aria-hidden />
      {!!unread && <span className="absolute top-1 right-1 min-w-4 rounded-full bg-danger-600 px-1 text-center text-[10px] leading-4 font-bold text-white tabular">{unread > 99 ? "99+" : unread}</span>}
    </Link>
  );
}

export function AppShell({
  title, subtitle, groups, user, signOut, notificationsHref, children, banner, switcher,
}: {
  title: string; subtitle?: string; groups: NavGroup[]; user: { name: string; email: string | null };
  signOut: () => Promise<void>; notificationsHref?: string; children: React.ReactNode; banner?: React.ReactNode;
  switcher?: { href: string; label: string }[];
}) {
  const [open, setOpen] = React.useState(false);
  const brand = (
    <div className="flex items-center gap-2.5 p-1.5">
      <LogoMark inverted className="size-8 shrink-0" />
      <span className="min-w-0">
        <span className="block truncate font-display text-[14px] font-semibold text-white">{title}</span>
        {subtitle && <span className="block truncate text-[12px] text-navy-200">{subtitle}</span>}
      </span>
    </div>
  );
  const footer = (
    <div className="space-y-1 border-t border-white/[0.07] p-3">
      {switcher && switcher.length > 0 && (
        <div className="mb-2 space-y-0.5">
          <p className="px-3 text-[11px] font-semibold tracking-[0.08em] text-navy-300 uppercase">Keçid</p>
          {switcher.map((s) => (
            <Link key={s.href} href={s.href} onClick={() => setOpen(false)} className="flex h-8 items-center rounded-md px-3 text-[13px] text-navy-100/80 hover:bg-white/[0.05] hover:text-white">{s.label}</Link>
          ))}
        </div>
      )}
      <Link href="/" className="flex h-9 items-center gap-3 rounded-md px-3 text-[14px] text-navy-100/80 hover:bg-white/[0.05] hover:text-white">
        <Store className="size-[18px] text-navy-300" aria-hidden /> Bağça axtarışı
      </Link>
      <div className="px-3 pt-2 text-[12px] text-navy-200">
        <p className="truncate font-medium text-white">{user.name}</p>
        {user.email && <p className="truncate">{user.email}</p>}
      </div>
      <form action={signOut}>
        <button type="submit" className="flex h-9 w-full cursor-pointer items-center gap-3 rounded-md px-3 text-[14px] text-navy-100/80 hover:bg-white/[0.05] hover:text-white">
          <LogOut className="size-[18px] text-navy-300" aria-hidden /> Çıxış
        </button>
      </form>
    </div>
  );
  return (
    <div className="min-h-dvh bg-background">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2">Əsas məzmuna keç</a>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[248px] flex-col bg-navy-900 lg:flex">
        <div className="p-3">{brand}</div>
        <div className="flex-1 overflow-y-auto px-3 py-3"><NavLinks groups={groups} /></div>
        {footer}
      </aside>
      <div className="flex min-h-dvh flex-col lg:pl-[248px]">
        {banner && <div role="status" className="border-b border-warning-600/30 bg-warning-50 px-4 py-2.5 text-[13px] font-medium text-warning-700 sm:px-6">{banner}</div>}
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/95 px-3 backdrop-blur sm:px-5">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger className="flex size-10 cursor-pointer items-center justify-center rounded-md hover:bg-accent lg:hidden" aria-label="Menyunu aç">
              <Menu className="size-5" aria-hidden />
            </SheetTrigger>
            <SheetContent side="left" className="w-[85%] max-w-xs border-none bg-navy-900 p-0 text-white">
              <SheetTitle className="sr-only">Menyu</SheetTitle>
              <div className="p-3">{brand}</div>
              <div className="flex-1 overflow-y-auto px-3 py-3"><NavLinks groups={groups} onNavigate={() => setOpen(false)} /></div>
              {footer}
            </SheetContent>
          </Sheet>
          <p className="min-w-0 flex-1 truncate font-display text-[15px] font-semibold text-navy-800 lg:hidden">{title}</p>
          <div className="ml-auto flex items-center gap-1">
            {notificationsHref && <NotificationBell href={notificationsHref} />}
          </div>
        </header>
        <main id="main" className="mx-auto w-full min-w-0 max-w-[1280px] flex-1 px-4 pt-6 pb-16 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
