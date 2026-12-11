import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/patterns/page-header";
import { ActionForm, NativeSelect, SubmitButton } from "@/components/app/action-form";
import { FormField } from "@/components/app/form-field";
import { Empty, KV, Panel, Status, fmtDateTime } from "@/components/app/kit";
import { decideVerificationAction } from "@/server/actions/admin";
import { db, requirePlatformAdmin } from "@/server/auth/viewer";

export const metadata = { title: "Yoxlama növbəsi" };
const LABEL: Record<string, string> = { legal_name: "Hüquqi ad", tax_id: "VÖEN", license_number: "Lisenziya", contact_person: "Əlaqə şəxsi", contact_phone: "Telefon", address: "Ünvan", declared_accurate: "Doğruluq bəyanı" };

export default async function VerificationQueue({ searchParams }: { searchParams: Promise<{ hamisi?: string }> }) {
  await requirePlatformAdmin();
  const all = (await searchParams).hamisi === "1";
  const rows = await db((tx) => tx<{ id: string; orgId: string; orgName: string; orgSlug: string; orgStatus: string; status: string; checklist: Record<string, unknown>;
    documentPaths: string[]; submitter: string | null; createdAt: Date; decisionNote: string | null; decidedAt: Date | null; listings: number }[]>`
    select v.id, o.id as org_id, o.display_name as org_name, o.slug as org_slug, o.status::text as org_status, v.status::text, v.checklist, v.document_paths,
           p.email::text as submitter, v.created_at, v.decision_note, v.decided_at,
           (select count(*)::int from public.listings l where l.organization_id = o.id and l.status = 'pending_review') as listings
    from public.verification_requests v join public.organizations o on o.id = v.organization_id left join public.profiles p on p.id = v.submitted_by
    where ${all ? tx`true` : tx`v.status = 'submitted'`} order by v.created_at ${all ? tx`desc` : tx`asc`} limit 100`);
  return (
    <div className="space-y-6">
      <PageHeader title="Yoxlama növbəsi" description="Təsdiq təşkilatı aktivləşdirir və yoxlamaya göndərilmiş bazar profillərini dərc edir. Rədd üçün səbəb tələb olunur. Qərarlar audit jurnalına yazılır."
        actions={<a className="inline-flex min-h-6 items-center text-sm font-medium text-forest-700 hover:underline" href={all ? "/admin/yoxlama" : "/admin/yoxlama?hamisi=1"}>{all ? "Yalnız gözləyənlər" : "Bütün sorğular"}</a>} />
      {rows.length === 0 && <Empty>Gözləyən sorğu yoxdur.</Empty>}
      {rows.map((r) => (
        <Panel key={r.id} title={<span className="flex flex-wrap items-center gap-2">{r.orgName}<Status value={r.status} /><Status value={r.orgStatus} /></span>}
          description={`${r.orgSlug} · göndərib: ${r.submitter ?? "—"} · ${fmtDateTime(r.createdAt)} · yoxlamada olan profil: ${r.listings}`}>
          <div className="grid gap-5 lg:grid-cols-2">
            <div>
              <KV items={Object.entries(r.checklist).map(([k, v]) => [LABEL[k] ?? k, v === true ? "Bəli" : v === null || v === "" ? "—" : String(v)])} />
              <p className="mt-3 text-[13px] text-charcoal-600">{r.documentPaths.length ? `${r.documentPaths.length} sənəd əlavə edilib.` : "Sənəd yüklənməyib — lazım olduqda təşkilatdan e-poçtla tələb edin."}</p>
              {r.decisionNote && <p className="mt-2 text-sm">Qərar qeydi: {r.decisionNote} ({fmtDateTime(r.decidedAt)})</p>}
            </div>
            {r.status === "submitted" && (
              <ActionForm action={decideVerificationAction} className="space-y-3">
                <input type="hidden" name="requestId" value={r.id} />
                <FormField name="decision" label="Qərar"><NativeSelect defaultValue="approved"><option value="approved">Təsdiqlə</option><option value="rejected">Rədd et</option></NativeSelect></FormField>
                <FormField name="note" label="Qeyd (rədd zamanı məcburidir, təşkilata göstərilir)" optional><Input maxLength={1000} /></FormField>
                <SubmitButton>Qərarı qeyd et</SubmitButton>
              </ActionForm>
            )}
          </div>
        </Panel>
      ))}
    </div>
  );
}
