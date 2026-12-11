import type { Metadata } from "next";
import { AppShell, type NavGroup } from "@/components/app/shell";
import { getViewerContext, requireViewer } from "@/server/auth/viewer";
import { signOutAction } from "@/server/actions/auth";

export const metadata: Metadata = { title: { default: "Valideyn kabineti", template: "%s · Valideyn kabineti" }, robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function FamilyLayout({ children }: { children: React.ReactNode }) {
  await requireViewer("/valideyn");
  const ctx = (await getViewerContext())!;
  const kids = new Map<string, string>();
  for (const g of ctx.guardianships) kids.set(g.childId, `${g.childFirstName} ${g.childLastName}`);
  const groups: NavGroup[] = [
    { items: [
      { href: "/valideyn", label: "Ümumi baxış", icon: "home", exact: true },
      { href: "/valideyn/muracietler", label: "Müraciətlərim", icon: "applications" },
      { href: "/valideyn/mesajlar", label: "Mesajlar", icon: "messages" },
      { href: "/valideyn/elanlar", label: "Elanlar", icon: "announcements" },
      { href: "/valideyn/bildirisler", label: "Bildirişlər", icon: "notifications" },
    ] },
    ...[...kids].map(([id, name]) => ({ label: name, items: [
      { href: `/valideyn/usaq/${id}/davamiyyet`, label: "Davamiyyət", icon: "attendance" as const },
      { href: `/valideyn/usaq/${id}/gundelik`, label: "Gündəlik hesabat", icon: "reports" as const },
      { href: `/valideyn/usaq/${id}/inkisaf`, label: "İnkişaf", icon: "development" as const },
      { href: `/valideyn/usaq/${id}/maliyye`, label: "Maliyyə", icon: "finance" as const },
      { href: `/valideyn/usaq/${id}/dersler`, label: "Dərslər və menyu", icon: "lessons" as const },
    ] })),
  ];
  const switcher = [
    ...ctx.memberships.map((m) => ({ href: `/app/${m.organizationId}`, label: m.organizationName ?? "Təşkilat" })),
    ...(ctx.platformRoles.length ? [{ href: "/admin", label: "Platforma idarəsi" }] : []),
  ];
  return (
    <AppShell title="Valideyn kabineti" subtitle={ctx.user.fullName ?? ctx.user.email ?? undefined} groups={groups}
      user={{ name: ctx.user.fullName ?? "Hesab", email: ctx.user.email }} signOut={signOutAction} notificationsHref="/valideyn/bildirisler" switcher={switcher}>
      {children}
    </AppShell>
  );
}
