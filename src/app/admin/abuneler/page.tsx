import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/patterns/page-header";
import { ActionForm, NativeSelect, SubmitButton } from "@/components/app/action-form";
import { FormField } from "@/components/app/form-field";
import { Panel, Status, Table, Td, fmtDate } from "@/components/app/kit";
import { setSubscriptionAction } from "@/server/actions/admin";
import { db, requirePlatformAdmin } from "@/server/auth/viewer";

export const metadata = { title: "Abunəliklər" };

export default async function AdminSubscriptions() {
  await requirePlatformAdmin();
  const d = await db(async (tx) => ({
    plans: await tx<{ code: string; name: { az?: string } }[]>`select code, name from public.plans order by code`,
    rows: await tx<{ orgId: string; orgName: string; orgStatus: string; plan: string | null; status: string | null; periodEnd: string | null; notes: string | null }[]>`
      select o.id as org_id, o.display_name as org_name, o.status::text as org_status, s.plan_code as plan, s.status::text, s.current_period_end::text as period_end, s.notes
      from public.organizations o
      left join lateral (select * from public.organization_subscriptions x where x.organization_id = o.id order by x.created_at desc limit 1) s on true
      where o.status <> 'archived' order by o.display_name limit 300`,
  }));
  const planName = new Map(d.plans.map((p) => [p.code, p.name.az ?? p.code]));
  return (
    <div className="space-y-6">
      <PageHeader title="Abunəliklər" description="Plan qiymətləri hələ təyin edilməyib və platforma ödəniş qəbul etmir; burada yalnız təşkilatın planı və müddəti qeyd olunur. Hər dəyişiklik yeni qeyd kimi saxlanılır." />
      <Panel>
        <Table head={["Təşkilat", "Plan", "Status", "Bitmə", "Dəyiş"]} empty="Təşkilat yoxdur.">
          {d.rows.map((r) => (
            <tr key={r.orgId}>
              <Td className="font-medium">{r.orgName}<span className="block"><Status value={r.orgStatus} /></span></Td>
              <Td>{r.plan ? planName.get(r.plan) : "—"}</Td><Td><Status value={r.status} /></Td><Td>{fmtDate(r.periodEnd)}</Td>
              <Td>
                <ActionForm action={setSubscriptionAction} resetOnSuccess={false} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="orgId" value={r.orgId} />
                  <NativeSelect name="plan" defaultValue={r.plan ?? "trial"} aria-label="Plan" className="w-36">{d.plans.map((p) => <option key={p.code} value={p.code}>{p.name.az ?? p.code}</option>)}</NativeSelect>
                  <NativeSelect name="status" defaultValue={r.status ?? "trialing"} aria-label="Status" className="w-32"><option value="trialing">Sınaq</option><option value="active">Aktiv</option><option value="past_due">Gecikib</option><option value="cancelled">Ləğv</option></NativeSelect>
                  <FormField name="periodEnd" label="Bitmə" className="w-40"><Input type="date" defaultValue={r.periodEnd ?? ""} /></FormField>
                  <SubmitButton size="sm" variant="outline">Saxla</SubmitButton>
                </ActionForm>
              </Td>
            </tr>
          ))}
        </Table>
      </Panel>
    </div>
  );
}
