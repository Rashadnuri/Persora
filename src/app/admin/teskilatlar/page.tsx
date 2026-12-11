import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/patterns/page-header";
import { ActionForm, NativeSelect, SubmitButton } from "@/components/app/action-form";
import { FormField } from "@/components/app/form-field";
import { Panel, Status, Table, Td, fmtDate } from "@/components/app/kit";
import { setOrganizationStatusAction } from "@/server/actions/admin";
import { db, requirePlatformAdmin } from "@/server/auth/viewer";

export const metadata = { title: "Təşkilatlar" };

export default async function AdminOrgs({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  await requirePlatformAdmin();
  const sp = await searchParams;
  const q = sp.q?.trim().slice(0, 80) || undefined;
  const status = ["pending_verification", "active", "suspended", "archived"].includes(sp.status ?? "") ? sp.status : undefined;
  const rows = await db((tx) => tx<{ id: string; displayName: string; slug: string; status: string; verificationStatus: string; isDemo: boolean; suspendedReason: string | null;
    createdAt: Date; members: number; listings: number }[]>`
    select o.id, o.display_name, o.slug, o.status::text, o.verification_status::text, o.is_demo, o.suspended_reason, o.created_at,
           (select count(*)::int from public.organization_members m where m.organization_id = o.id and m.status = 'active') as members,
           (select count(*)::int from public.listings l where l.organization_id = o.id and l.status = 'published') as listings
    from public.organizations o
    where true ${status ? tx`and o.status = ${status}::public.org_status` : tx``}
      ${q ? tx`and (o.display_name ilike ${"%" + q.replace(/[%_\\]/g, "\\$&") + "%"} or o.slug ilike ${"%" + q.replace(/[%_\\]/g, "\\$&") + "%"})` : tx``}
    order by o.created_at desc limit 200`);
  return (
    <div className="space-y-6">
      <PageHeader title="Təşkilatlar" description="Dayandırma ictimai profili dərhal gizlədir və təşkilatın bütün dəyişiklik əməliyyatlarını bağlayır (yalnız oxuma qalır)." />
      <form method="get" className="flex flex-wrap gap-2">
        <Input name="q" defaultValue={q} placeholder="Ad və ya slug" className="max-w-64" aria-label="Axtarış" />
        <NativeSelect name="status" defaultValue={status ?? ""} className="max-w-56" aria-label="Status"><option value="">Bütün statuslar</option><option value="pending_verification">Yoxlamada</option><option value="active">Aktiv</option><option value="suspended">Dayandırılıb</option><option value="archived">Arxivdə</option></NativeSelect>
        <Button type="submit" variant="outline">Süz</Button>
      </form>
      <Panel>
        <Table head={["Təşkilat", "Status", "Yoxlama", "Əməkdaş", "Profil", "Yaradılıb", "Əməliyyat"]} empty="Təşkilat tapılmadı.">
          {rows.map((o) => (
            <tr key={o.id}>
              <Td className="font-medium">{o.displayName}<span className="block text-[12px] font-normal text-charcoal-500">{o.slug}{o.isDemo ? " · DEMO" : ""}</span>{o.suspendedReason && <span className="block text-[12px] font-normal text-danger-700">{o.suspendedReason}</span>}</Td>
              <Td><Status value={o.status} /></Td><Td><Status value={o.verificationStatus} /></Td>
              <Td>{o.members}</Td><Td>{o.listings}</Td><Td>{fmtDate(o.createdAt)}</Td>
              <Td>
                <ActionForm action={setOrganizationStatusAction} className="flex min-w-72 flex-wrap items-end gap-2">
                  <input type="hidden" name="orgId" value={o.id} />
                  <NativeSelect name="status" defaultValue={o.status === "suspended" ? "active" : "suspended"} aria-label="Yeni status" className="w-36">
                    <option value="active">Aktivləşdir</option><option value="suspended">Dayandır</option><option value="archived">Arxivlə</option>
                  </NativeSelect>
                  <FormField name="reason" label="Səbəb" className="w-40"><Input maxLength={500} /></FormField>
                  <SubmitButton size="sm" variant="outline">Tətbiq et</SubmitButton>
                </ActionForm>
              </Td>
            </tr>
          ))}
        </Table>
      </Panel>
    </div>
  );
}
