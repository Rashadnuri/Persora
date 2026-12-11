import type { Metadata } from "next";
import { AppShell } from "@/components/app/shell";
import { requirePlatformAdmin } from "@/server/auth/viewer";
import { signOutAction } from "@/server/actions/auth";

export const metadata: Metadata = { title: { default: "Platforma idarəsi", template: "%s · Platforma idarəsi" }, robots: { index: false } };
export const dynamic = "force-dynamic";

const ROLE: Record<string, string> = { super_admin: "Super administrator", moderator: "Moderator", support: "Dəstək" };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // UI gate only: every admin query and action is authorized again by the database.
  const ctx = await requirePlatformAdmin();
  const switcher = [
    ...ctx.memberships.map((m) => ({ href: `/app/${m.organizationId}`, label: m.organizationName ?? "Təşkilat" })),
    ...(ctx.guardianships.length ? [{ href: "/valideyn", label: "Valideyn kabineti" }] : []),
  ];
  return (
    <AppShell title="Platforma idarəsi" subtitle={ctx.platformRoles.map((r) => ROLE[r] ?? r).join(", ")} signOut={signOutAction}
      user={{ name: ctx.user.fullName ?? "Hesab", email: ctx.user.email }} notificationsHref="/admin/bildirisler" switcher={switcher}
      groups={[
        { items: [{ href: "/admin", label: "Ümumi baxış", icon: "dashboard", exact: true }] },
        { label: "Təşkilatlar", items: [
          { href: "/admin/yoxlama", label: "Yoxlama növbəsi", icon: "verification" },
          { href: "/admin/teskilatlar", label: "Təşkilatlar", icon: "organizations" },
          { href: "/admin/profiller", label: "Bazar profilləri", icon: "school" },
          { href: "/admin/abuneler", label: "Abunəliklər", icon: "subscriptions" },
        ] },
        { label: "Moderasiya", items: [
          { href: "/admin/reyler", label: "Rəylər", icon: "reviews" },
          { href: "/admin/muracietler", label: "Şikayət və müraciətlər", icon: "flags" },
        ] },
        { label: "Sistem", items: [
          { href: "/admin/istifadeciler", label: "İstifadəçilər", icon: "users" },
          { href: "/admin/audit", label: "Audit jurnalı", icon: "audit" },
        ] },
      ]}>
      {children}
    </AppShell>
  );
}
