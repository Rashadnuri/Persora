import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/patterns/page-header";
import { Panel, Table, Td, fmtDateTime } from "@/components/app/kit";
import { db, requirePlatformAdmin } from "@/server/auth/viewer";

export const metadata = { title: "Audit jurnalı" };

export default async function AdminAudit({ searchParams }: { searchParams: Promise<{ action?: string; entity?: string }> }) {
  await requirePlatformAdmin();
  const sp = await searchParams;
  const action = sp.action?.trim().slice(0, 60) || undefined;
  const entity = sp.entity?.trim().slice(0, 60) || undefined;
  const rows = await db((tx) => tx<{ id: number; occurredAt: Date; actor: string | null; orgName: string | null; action: string; entityType: string; entityId: string | null; after: unknown }[]>`
    select a.id, a.occurred_at, p.email::text as actor, o.display_name as org_name, a.action, a.entity_type, a.entity_id, a.after
    from public.audit_log a left join public.profiles p on p.id = a.actor_user_id left join public.organizations o on o.id = a.organization_id
    where true ${action ? tx`and a.action ilike ${action.replace(/[%_\\]/g, "\\$&") + "%"}` : tx``} ${entity ? tx`and a.entity_type = ${entity}` : tx``}
    order by a.id desc limit 200`);
  return (
    <div className="space-y-6">
      <PageHeader title="Audit jurnalı" description="Dəyişdirilə bilməyən jurnal: maliyyə, icazə, moderasiya və platforma əməliyyatları. Son 200 qeyd." />
      <form method="get" className="flex flex-wrap gap-2">
        <Input name="action" defaultValue={action} placeholder="Əməliyyat (məs. payment, admin.)" className="max-w-64" aria-label="Əməliyyat" />
        <Input name="entity" defaultValue={entity} placeholder="Cədvəl (məs. invoices)" className="max-w-56" aria-label="Cədvəl" />
        <Button type="submit" variant="outline">Süz</Button>
      </form>
      <Panel>
        <Table head={["Vaxt", "İcraçı", "Təşkilat", "Əməliyyat", "Obyekt", "Məlumat"]} empty="Qeyd yoxdur.">
          {rows.map((r) => (
            <tr key={r.id}>
              <Td className="whitespace-nowrap">{fmtDateTime(r.occurredAt)}</Td><Td>{r.actor ?? "sistem"}</Td><Td>{r.orgName ?? "—"}</Td>
              <Td className="font-mono text-[12px]">{r.action}</Td><Td className="font-mono text-[12px]">{r.entityType}{r.entityId ? ` · ${r.entityId.slice(0, 8)}` : ""}</Td>
              <Td className="max-w-sm truncate font-mono text-[12px] text-charcoal-600" >{r.after ? JSON.stringify(r.after).slice(0, 160) : ""}</Td>
            </tr>
          ))}
        </Table>
      </Panel>
    </div>
  );
}
