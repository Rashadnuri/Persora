import type { Metadata } from "next";
import { AppShell, type NavGroup, type NavItem } from "@/components/app/shell";
import { orgAccess } from "@/server/auth/org-access";
import { signOutAction } from "@/server/actions/auth";

export const metadata: Metadata = { title: { default: "İş sahəsi", template: "%s · Presora" }, robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function OrgLayout({ children, params }: { children: React.ReactNode; params: Promise<{ org: string }> }) {
  const { org } = await params;
  const { ctx, membership, caps, summary } = await orgAccess(org);
  const base = `/app/${org}`;
  const item = (show: boolean, i: NavItem) => (show ? [i] : []);
  const groups = ([
    { items: [{ href: base, label: "Ümumi baxış", icon: "dashboard" as const, exact: true }] },
    { label: "Gündəlik iş", items: [
      ...item(caps.has("attendance.read"), { href: `${base}/davamiyyet`, label: "Davamiyyət", icon: "attendance" }),
      ...item(caps.has("daily_report.read"), { href: `${base}/gundelik`, label: "Gündəlik hesabatlar", icon: "reports" }),
      ...item(caps.has("lesson.read"), { href: `${base}/dersler`, label: "Dərs planları", icon: "lessons" }),
      ...item(caps.has("message.staff"), { href: `${base}/mesajlar`, label: "Mesajlar", icon: "messages" }),
      ...item(caps.has("announcement.manage"), { href: `${base}/elanlar`, label: "Elanlar", icon: "announcements" }),
    ] },
    { label: "Uşaqlar və qruplar", items: [
      ...item(caps.has("child.read"), { href: `${base}/usaqlar`, label: "Uşaqlar", icon: "children" }),
      ...item(caps.has("child.read") || caps.has("classroom.manage"), { href: `${base}/qruplar`, label: "Qruplar", icon: "classrooms" }),
      ...item(caps.has("enrollment.read"), { href: `${base}/muracietler`, label: "Müraciətlər", icon: "inquiries" }),
    ] },
    { label: "İdarəetmə", items: [
      ...item(caps.has("finance.read"), { href: `${base}/maliyye`, label: "Maliyyə", icon: "finance" }),
      ...item(caps.has("staff.read"), { href: `${base}/komanda`, label: "Komanda", icon: "staff" }),
      ...item(caps.has("listing.manage") || caps.has("review.respond"), { href: `${base}/profil`, label: "Bazar profili", icon: "school" }),
      ...item(caps.has("org.settings.manage") || caps.has("org.branches.manage"), { href: `${base}/ayarlar`, label: "Ayarlar", icon: "settings" }),
    ] },
  ] satisfies NavGroup[]).filter((g) => g.items.length > 0);
  const switcher = [
    ...ctx.memberships.filter((m) => m.organizationId !== org).map((m) => ({ href: `/app/${m.organizationId}`, label: m.organizationName ?? "Təşkilat" })),
    ...(ctx.guardianships.length ? [{ href: "/valideyn", label: "Valideyn kabineti" }] : []),
    ...(ctx.platformRoles.length ? [{ href: "/admin", label: "Platforma idarəsi" }] : []),
  ];
  let banner: React.ReactNode = null;
  if (summary.status === "suspended") banner = <>Təşkilatın fəaliyyəti platforma tərəfindən dayandırılıb{summary.suspendedReason ? `: ${summary.suspendedReason}` : ""}. Məlumatlara yalnız baxmaq mümkündür; bazar profili gizlədilib.</>;
  else if (summary.status === "archived") banner = <>Təşkilat arxivləşdirilib. Məlumatlara yalnız baxmaq mümkündür.</>;
  else if (summary.verificationStatus !== "approved") banner = <>Təşkilat hələ təsdiqlənməyib, bazar profili ictimai axtarışda görünmür. {summary.verificationStatus === "submitted" ? "Yoxlama sorğunuz baxılır." : "Ayarlar bölməsindən yoxlama sorğusu göndərin."}</>;
  return (
    <AppShell title={summary.displayName} subtitle={membership.roles.map((r) => ROLE_LABEL[r.role] ?? r.role).join(", ") || undefined}
      groups={groups} user={{ name: ctx.user.fullName ?? "Hesab", email: ctx.user.email }} signOut={signOutAction}
      notificationsHref={`${base}/bildirisler`} switcher={switcher} banner={banner}>
      {children}
    </AppShell>
  );
}

const ROLE_LABEL: Record<string, string> = {
  owner: "Sahib", admin: "Administrator", branch_manager: "Filial müdiri", admissions: "Qəbul", accountant: "Mühasib", teacher: "Müəllim", assistant: "Köməkçi",
};
