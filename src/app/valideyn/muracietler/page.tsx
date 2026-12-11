import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/patterns/page-header";
import { Panel, Status, Table, Td, fmtDate } from "@/components/app/kit";
import { db, requireViewer } from "@/server/auth/viewer";
import { myApplications } from "@/server/queries/portal";

export const metadata = { title: "Müraciətlərim" };
const KIND: Record<string, string> = { inquiry: "Sual", visit: "Ziyarət", application: "Qeydiyyat" };

export default async function ApplicationsPage() {
  await requireViewer("/valideyn/muracietler");
  const rows = await db((tx) => myApplications(tx));
  return (
    <div className="space-y-6">
      <PageHeader title="Müraciətlərim" description="Hesabınızla göndərdiyiniz sorğular, ziyarət və qeydiyyat müraciətləri." actions={<Button asChild variant="outline"><Link href="/bagcalar">Bağça axtar</Link></Button>} />
      <Panel>
        <Table head={["Bağça", "Növ", "Uşaq", "Tarix", "Status", "Bağçanın qeydi"]} empty="Hələ müraciət yoxdur.">
          {rows.map((a) => (
            <tr key={a.id}>
              <Td className="font-medium">{a.listingSlug ? <Link className="hover:underline" href={`/bagcalar/${a.listingSlug}`}>{a.listingName}</Link> : a.listingName ?? "—"}</Td>
              <Td>{KIND[a.kind] ?? a.kind}</Td>
              <Td>{[a.childFirstName, a.childLastName].filter(Boolean).join(" ") || "—"}</Td>
              <Td className="whitespace-nowrap">{fmtDate(a.createdAt)}</Td>
              <Td><Status value={a.status} /></Td>
              <Td className="text-charcoal-600">{a.decisionNote ?? ""}</Td>
            </tr>
          ))}
        </Table>
      </Panel>
    </div>
  );
}
