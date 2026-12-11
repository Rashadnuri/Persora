import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { ChildTabs } from "@/components/app/child-tabs";
import { db, requireViewer } from "@/server/auth/viewer";
import { myChild } from "@/server/queries/portal";

/** The child must be linked to the signed-in guardian; anything else is a 404 (no existence oracle). */
export default async function ChildLayout({ children, params }: { children: React.ReactNode; params: Promise<{ child: string }> }) {
  const { child } = await params;
  const actor = await requireViewer(`/valideyn/usaq/${child}`);
  if (!/^[0-9a-f-]{36}$/i.test(child)) notFound();
  const c = await db((tx) => myChild(tx, actor.userId, child));
  if (!c) notFound();
  const base = `/valideyn/usaq/${c.id}`;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex flex-wrap items-center gap-2 font-display text-[22px] font-semibold text-navy-800 sm:text-2xl">
          {c.firstName} {c.lastName}{c.isDemo && <Badge variant="demo">Demo</Badge>}
        </h1>
        <p className="text-sm text-charcoal-500">{[c.organizationName, c.classroomName].filter(Boolean).join(" · ")}</p>
      </div>
      <ChildTabs tabs={[
        { href: `${base}/davamiyyet`, label: "Davamiyyət" },
        { href: `${base}/gundelik`, label: "Gündəlik" },
        { href: `${base}/inkisaf`, label: "İnkişaf" },
        { href: `${base}/maliyye`, label: "Maliyyə" },
        { href: `${base}/dersler`, label: "Dərslər və menyu" },
      ]} />
      {children}
    </div>
  );
}
