import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/patterns/page-header";
import { ActionForm, CheckField, NativeSelect, SubmitButton } from "@/components/app/action-form";
import { FormField } from "@/components/app/form-field";
import { Panel, Status, Table, Td, fmtDateTime } from "@/components/app/kit";
import { createBranchAction, submitVerificationAction, updateBranchAction, updateOrganizationAction } from "@/server/actions/org";
import { db } from "@/server/auth/viewer";
import { getReference, type Reference } from "@/server/queries/marketplace";
import { branches, orgCapabilities, orgSummary } from "@/server/queries/org";
import { requireOrgCap } from "@/server/auth/org-access";

export const metadata = { title: "Ayarlar" };

function PlaceFields({ reference: ref, cityId, districtId, scope }: { reference: Reference; cityId?: number | null; districtId?: number | null; scope?: string }) {
  return (
    <>
      <FormField scope={scope} name="cityId" label="Şəhər" optional><NativeSelect defaultValue={String(cityId ?? "")}><option value="">—</option>{ref.cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</NativeSelect></FormField>
      <FormField scope={scope} name="districtId" label="Rayon" optional>
        <NativeSelect defaultValue={String(districtId ?? "")}><option value="">—</option>
          {ref.cities.map((c) => <optgroup key={c.id} label={c.name}>{ref.districts.filter((x) => x.cityId === c.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>)}
        </NativeSelect>
      </FormField>
    </>
  );
}

export default async function SettingsPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  await requireOrgCap(org, "org.settings.manage", "org.branches.manage");
  const d = await db(async (tx) => ({
    org: (await orgSummary(tx, org))!, caps: await orgCapabilities(tx, org), branches: await branches(tx, org), ref: await getReference(tx),
    requests: await tx<{ id: string; status: string; decisionNote: string | null; createdAt: Date; decidedAt: Date | null }[]>`
      select id, status::text, decision_note, created_at, decided_at from public.verification_requests where organization_id = ${org} order by created_at desc limit 20`,
  }));
  const settings = d.caps.has("org.settings.manage");
  const branchesManage = d.caps.has("org.branches.manage");
  const hidden = <input type="hidden" name="org" value={org} />;
  const pending = d.requests.some((r) => r.status === "submitted");
  return (
    <div className="space-y-6">
      <PageHeader title="Ayarlar" description="Təşkilat məlumatları, filiallar və platforma yoxlaması." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Təşkilat" description={<span className="flex flex-wrap items-center gap-2">Status: <Status value={d.org.status} /> Yoxlama: <Status value={d.org.verificationStatus} /></span>}>
          {settings ? (
            <ActionForm action={updateOrganizationAction} resetOnSuccess={false} className="space-y-3">
              {hidden}
              <FormField name="displayName" label="Görünən ad"><Input maxLength={120} defaultValue={d.org.displayName} /></FormField>
              <FormField name="legalName" label="Hüquqi ad" optional><Input maxLength={200} defaultValue={d.org.legalName ?? ""} /></FormField>
              <FormField name="taxId" label="VÖEN" optional><Input maxLength={20} defaultValue={d.org.taxId ?? ""} /></FormField>
              <SubmitButton>Yadda saxla</SubmitButton>
            </ActionForm>
          ) : <p className="text-sm">{d.org.displayName}</p>}
        </Panel>
        <Panel title="Platforma yoxlaması" description="Təsdiqdən sonra təşkilat aktivləşir və yoxlamaya göndərilmiş bazar profilləri dərc olunur.">
          {d.requests.length > 0 && (
            <Table head={["Göndərilib", "Status", "Qərar", "Qeyd"]}>
              {d.requests.map((r) => <tr key={r.id}><Td>{fmtDateTime(r.createdAt)}</Td><Td><Status value={r.status} /></Td><Td>{fmtDateTime(r.decidedAt)}</Td><Td className="text-charcoal-600">{r.decisionNote ?? ""}</Td></tr>)}
            </Table>
          )}
          {settings && d.org.verificationStatus !== "approved" && !pending && (
            <ActionForm action={submitVerificationAction} className="mt-4 space-y-3 border-t pt-4">
              {hidden}
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField name="legalName" label="Hüquqi ad"><Input maxLength={200} defaultValue={d.org.legalName ?? ""} /></FormField>
                <FormField name="taxId" label="VÖEN"><Input maxLength={10} inputMode="numeric" defaultValue={d.org.taxId ?? ""} /></FormField>
                <FormField name="licenseNumber" label="Lisenziya nömrəsi" optional><Input maxLength={80} /></FormField>
                <FormField name="contactPerson" label="Əlaqə şəxsi"><Input maxLength={120} /></FormField>
                <FormField name="contactPhone" label="Əlaqə telefonu" optional><Input type="tel" placeholder="+994501234567" /></FormField>
                <FormField name="address" label="Hüquqi ünvan"><Input maxLength={300} /></FormField>
              </div>
              <CheckField name="confirm" label="Təqdim etdiyim məlumatların doğru olduğunu təsdiqləyirəm. Platforma komandası sənədlərin surətlərini ayrıca tələb edə bilər." />
              <SubmitButton>Yoxlamaya göndər</SubmitButton>
            </ActionForm>
          )}
          {pending && <p className="mt-3 text-sm text-charcoal-600">Sorğunuz baxılır. Nəticə barədə bildiriş alacaqsınız.</p>}
        </Panel>
      </div>
      <Panel title="Filiallar">
        <div className="space-y-3">
          {d.branches.map((b) => branchesManage ? (
            <details key={b.id} className="rounded-lg border p-3">
              <summary className="cursor-pointer text-sm font-medium">{b.name} <span className="font-normal text-charcoal-500">{b.addressLine ? `· ${b.addressLine}` : ""}</span></summary>
              <ActionForm action={updateBranchAction} resetOnSuccess={false} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {hidden}<input type="hidden" name="branchId" value={b.id} />
                <FormField scope={b.id} name="name" label="Ad"><Input maxLength={120} defaultValue={b.name} /></FormField>
                <PlaceFields scope={b.id} reference={d.ref} cityId={b.cityId} districtId={b.districtId} />
                <FormField scope={b.id} name="addressLine" label="Ünvan" optional><Input maxLength={300} defaultValue={b.addressLine ?? ""} /></FormField>
                <FormField scope={b.id} name="phone" label="Telefon" optional><Input type="tel" defaultValue={b.phone ?? ""} /></FormField>
                <FormField scope={b.id} name="email" label="E-poçt" optional><Input type="email" defaultValue={b.email ?? ""} /></FormField>
                <FormField scope={b.id} name="hours" label="İş saatları" optional hint="Məs. B.e.–Cümə 08:00–19:00" className="sm:col-span-2"><Input maxLength={200} defaultValue={b.openingHours?.text ?? ""} /></FormField>
                <div className="flex items-end"><SubmitButton size="sm" variant="outline">Yadda saxla</SubmitButton></div>
              </ActionForm>
            </details>
          ) : <p key={b.id} className="text-sm">{b.name}</p>)}
        </div>
        {branchesManage && (
          <ActionForm action={createBranchAction} className="mt-5 grid gap-3 border-t pt-5 sm:grid-cols-2 lg:grid-cols-3">
            {hidden}
            <FormField name="name" label="Yeni filialın adı"><Input maxLength={120} /></FormField>
            <PlaceFields reference={d.ref} />
            <FormField name="addressLine" label="Ünvan" optional><Input maxLength={300} /></FormField>
            <FormField name="phone" label="Telefon" optional><Input type="tel" placeholder="+994501234567" /></FormField>
            <div className="flex items-end"><SubmitButton>Filial yarat</SubmitButton></div>
          </ActionForm>
        )}
      </Panel>
    </div>
  );
}
