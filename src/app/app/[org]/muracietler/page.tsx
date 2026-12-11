import Link from "next/link";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/patterns/page-header";
import { ActionForm, NativeSelect, SubmitButton } from "@/components/app/action-form";
import { FormField } from "@/components/app/form-field";
import { Empty, KV, Panel, Status, bakuToday, fmtDate, fmtDateTime } from "@/components/app/kit";
import { approveApplicationAction, confirmVisitAction, setInquiryStatusAction } from "@/server/actions/org";
import { db } from "@/server/auth/viewer";
import { classrooms, feePlans, orgCapabilities } from "@/server/queries/org";
import { formatMoney } from "@/lib/format";
import { requireOrgCap } from "@/server/auth/org-access";

export const metadata = { title: "Müraciətlər" };
const KIND: Record<string, string> = { inquiry: "Sual", visit: "Ziyarət", application: "Qeydiyyat müraciəti" };
const NEXT: [string, string][] = [["contacted", "Əlaqə saxlanılıb"], ["visit_scheduled", "Ziyarət planlaşdırılıb"], ["offered", "Yer təklif edilib"], ["waitlisted", "Gözləmə siyahısı"], ["closed_lost", "Bağla"]];

function slotText(range: string) {
  const m = /^[[(]"?([^",]+)"?,"?([^",\])]+)"?[\])]$/.exec(range);
  if (!m) return range;
  return `${fmtDateTime(new Date(m[1]!))} – ${fmtDateTime(new Date(m[2]!)).slice(-5)}`;
}

export default async function InquiriesPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ status?: string; kind?: string }> }) {
  const { org } = await params;
  await requireOrgCap(org, "enrollment.read");
  const sp = await searchParams;
  const closed = sp.status === "closed";
  const kind = ["inquiry", "visit", "application"].includes(sp.kind ?? "") ? sp.kind : undefined;
  const d = await db(async (tx) => {
    const caps = await orgCapabilities(tx, org);
    const rows = await tx<{ id: string; kind: string; status: string; contactName: string; contactPhone: string; contactEmail: string | null;
      childFirstName: string | null; childLastName: string | null; childBirthDate: string | null; desiredStart: string | null; message: string | null;
      decisionNote: string | null; createdAt: Date; listingName: string; hasAccount: boolean; enrollmentId: string | null;
      visits: { id: string; status: string; slots: string[]; confirmed: string | null }[] }[]>`
      select i.id, i.kind, i.status::text, i.contact_name, i.contact_phone, i.contact_email::text, i.child_first_name, i.child_last_name,
             i.child_birth_date::text, i.desired_start::text, i.message, i.decision_note, i.created_at, l.name as listing_name,
             i.parent_user_id is not null as has_account, i.enrollment_id,
             coalesce((select json_agg(json_build_object('id', v.id, 'status', v.status, 'slots', v.preferred_slots::text[], 'confirmed', v.confirmed_slot::text))
                       from public.visit_requests v where v.inquiry_id = i.id), '[]'::json) as visits
      from public.inquiries i join public.listings l on l.id = i.listing_id
      where i.organization_id = ${org}
        and ${closed ? tx`i.status in ('enrolled','closed_lost')` : tx`i.status not in ('enrolled','closed_lost')`}
        ${kind ? tx`and i.kind = ${kind}` : tx``}
      order by i.created_at desc limit 100`;
    const manage = caps.has("enrollment.manage");
    return { caps, rows, rooms: manage ? await classrooms(tx, org) : [], plans: manage ? await feePlans(tx, org) : [] };
  });
  const manage = d.caps.has("enrollment.manage");
  const hidden = (id: string) => <><input type="hidden" name="org" value={org} /><input type="hidden" name="inquiryId" value={id} /></>;
  return (
    <div className="space-y-6">
      <PageHeader title="Müraciətlər" description="Bazar profilindən gələn suallar, ziyarət və qeydiyyat müraciətləri. Hər status dəyişikliyi valideynə bildirilir." />
      <form method="get" className="flex flex-wrap gap-2">
        <NativeSelect name="status" defaultValue={closed ? "closed" : ""} aria-label="Vəziyyət" className="max-w-48"><option value="">Açıq</option><option value="closed">Bağlanmış</option></NativeSelect>
        <NativeSelect name="kind" defaultValue={kind ?? ""} aria-label="Növ" className="max-w-56"><option value="">Bütün növlər</option>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect>
        <button type="submit" className="rounded-md border px-3 text-sm font-medium hover:bg-accent">Süz</button>
      </form>
      {d.rows.length === 0 && <Empty>Müraciət yoxdur.</Empty>}
      <div className="space-y-4">
        {d.rows.map((i) => (
          <Panel key={i.id} title={<span className="flex flex-wrap items-center gap-2">{i.contactName}<Status value={i.status} /></span>}
            description={`${KIND[i.kind] ?? i.kind} · ${i.listingName} · ${fmtDateTime(i.createdAt)}`}>
            <div className="grid gap-5 lg:grid-cols-2">
              <div className="space-y-3">
                <KV items={[
                  ["Telefon", <a key="p" className="hover:underline" href={`tel:${i.contactPhone}`}>{i.contactPhone}</a>],
                  ["E-poçt", i.contactEmail ?? "—"],
                  ["Uşaq", [i.childFirstName, i.childLastName].filter(Boolean).join(" ") || "—"],
                  ["Doğum tarixi", fmtDate(i.childBirthDate)],
                  ["İstənilən başlama", fmtDate(i.desiredStart)],
                  ["Hesab", i.hasAccount ? "Platformada hesabı var" : "Hesabsız sorğu"],
                ]} />
                {i.message && <p className="rounded-md bg-charcoal-50 p-3 text-sm whitespace-pre-line">{i.message}</p>}
                {i.decisionNote && <p className="text-[13px] text-charcoal-600">Qeyd: {i.decisionNote}</p>}
                {i.enrollmentId && <p className="text-sm">Uşaq qəbul edilib. <Link className="font-medium text-forest-700 hover:underline" href={`/app/${org}/usaqlar`}>Uşaqlar</Link></p>}
                {i.visits.map((v) => (
                  <div key={v.id} className="rounded-md border p-3 text-sm">
                    <p className="mb-1 flex items-center gap-2 font-medium">Ziyarət <Status value={v.status} /></p>
                    {v.confirmed ? <p>Təsdiqlənmiş vaxt: {slotText(v.confirmed)}</p> : manage && !closed ? (
                      <ActionForm action={confirmVisitAction} className="space-y-2">
                        <input type="hidden" name="org" value={org} /><input type="hidden" name="visitId" value={v.id} />
                        <fieldset className="space-y-1"><legend className="text-[13px] text-charcoal-600">Valideynin təklif etdiyi vaxtlar</legend>
                          {v.slots.map((s, n) => <label key={n} className="flex items-center gap-2"><input type="radio" name="slot" value={n} defaultChecked={n === 0} className="accent-forest-700" />{slotText(s)}</label>)}
                        </fieldset>
                        <SubmitButton size="sm" variant="outline">Vaxtı təsdiqlə</SubmitButton>
                      </ActionForm>
                    ) : <ul>{v.slots.map((s, n) => <li key={n}>{slotText(s)}</li>)}</ul>}
                  </div>
                ))}
              </div>
              {manage && !closed && (
                <div className="space-y-5">
                  <ActionForm action={setInquiryStatusAction} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
                    {hidden(i.id)}
                    <FormField name="status" label="Yeni status"><NativeSelect defaultValue="contacted">{NEXT.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect></FormField>
                    <FormField name="note" label="Valideyn üçün qeyd" optional><Input maxLength={1000} /></FormField>
                    <div className="flex items-end"><SubmitButton variant="outline">Yenilə</SubmitButton></div>
                  </ActionForm>
                  {i.kind === "application" && (
                    <ActionForm action={approveApplicationAction} className="space-y-3 rounded-lg border border-forest-200 bg-forest-50/50 p-4">
                      {hidden(i.id)}
                      <p className="text-sm font-semibold text-charcoal-900">Qəbul et və qrupa yaz</p>
                      <p className="text-[13px] text-charcoal-600">Bir əməliyyatda: uşaq qeydiyyatı, valideynin hesabı ilə əlaqə (tam icazələrlə), qrupa yazılma. Qrupda yer yoxdursa heç nə dəyişmir.</p>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <FormField name="classroomId" label="Qrup">
                          <NativeSelect defaultValue=""><option value="">Seçin</option>{d.rooms.map((r) => <option key={r.id} value={r.id} disabled={r.enrolled >= r.capacity}>{r.name} · {r.branchName} ({r.enrolled}/{r.capacity})</option>)}</NativeSelect>
                        </FormField>
                        <FormField name="feePlanId" label="Ödəniş planı" optional>
                          <NativeSelect defaultValue=""><option value="">—</option>{d.plans.map((p) => <option key={p.id} value={p.id}>{p.name.az} · {formatMoney(p.amountMinor, { decimals: true })}</option>)}</NativeSelect>
                        </FormField>
                        <FormField name="startsOn" label="Başlama tarixi"><Input type="date" defaultValue={i.desiredStart && i.desiredStart > bakuToday() ? i.desiredStart : bakuToday()} /></FormField>
                        <FormField name="relationship" label="Müraciət edənin qohumluğu">
                          <NativeSelect defaultValue="mother"><option value="mother">Ana</option><option value="father">Ata</option><option value="grandparent">Nənə / baba</option><option value="legal_guardian">Qəyyum</option><option value="other">Digər</option></NativeSelect>
                        </FormField>
                      </div>
                      <SubmitButton disabled={!i.hasAccount}>Qəbul et</SubmitButton>
                      {!i.hasAccount && <p className="text-[12px] text-charcoal-500">Hesabsız müraciət qəbul edilə bilməz.</p>}
                    </ActionForm>
                  )}
                </div>
              )}
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}
