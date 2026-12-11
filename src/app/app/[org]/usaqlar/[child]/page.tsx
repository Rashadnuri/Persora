import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/patterns/page-header";
import { ActionButton, ActionForm, CheckField, NativeSelect, SubmitButton } from "@/components/app/action-form";
import { FormField } from "@/components/app/form-field";
import { Empty, KV, Money, Panel, Status, Table, Td, bakuToday, fmtDate, fmtTime } from "@/components/app/kit";
import { addGuardianAction, addObservationAction, endEnrollmentAction, enrollChildAction, inviteGuardianAction, updateGuardianLinkAction } from "@/server/actions/org";
import { db } from "@/server/auth/viewer";
import { getChild } from "@/server/repositories/children";
import { classrooms, feePlans, orgCapabilities } from "@/server/queries/org";
import { formatMoney } from "@/lib/format";
import { requireOrgCap } from "@/server/auth/org-access";

export const metadata = { title: "Uşaq" };
const REL: Record<string, string> = { mother: "Ana", father: "Ata", grandparent: "Nənə / baba", legal_guardian: "Qəyyum", other: "Digər", parent: "Valideyn" };
const KIND: Record<string, string> = { observation: "Müşahidə", feedback: "Rəy", assessment: "Qiymətləndirmə" };

export default async function ChildPage({ params }: { params: Promise<{ org: string; child: string }> }) {
  const { org, child } = await params;
  await requireOrgCap(org, "child.read");
  if (!/^[0-9a-f-]{36}$/i.test(child)) notFound();
  const d = await db(async (tx) => {
    const c = await getChild(tx, child);
    if (!c || c.organizationId !== org) return null;
    const caps = await orgCapabilities(tx, org);
    const guardians = await tx<{ guardianId: string; fullName: string; phone: string | null; email: string | null; linked: boolean; relationship: string;
      isPrimary: boolean; canPickup: boolean; canViewReports: boolean; canViewFinance: boolean; canMessage: boolean; isActive: boolean; pendingInvite: boolean }[]>`
      select g.id as guardian_id, g.full_name, g.phone, g.email::text, g.user_id is not null as linked, cg.relationship, cg.is_primary,
             cg.can_pickup, cg.can_view_reports, cg.can_view_finance, cg.can_message, cg.is_active,
             exists (select 1 from public.invitations i where i.guardian_id = g.id and i.status = 'pending' and i.expires_at > now()) as pending_invite
      from public.child_guardians cg join public.guardians g on g.id = cg.guardian_id
      where cg.child_id = ${child} order by cg.is_active desc, cg.is_primary desc, g.full_name`;
    const att = await tx<{ date: string; status: string; checkInAt: Date | null; checkOutAt: Date | null }[]>`
      select date::text, status::text, check_in_at, check_out_at from public.attendance_records where child_id = ${child} order by date desc limit 10`;
    const obs = await tx<{ id: string; kind: string; level: string | null; body: string; visibility: string; observedOn: string }[]>`
      select id, kind, level, body, visibility::text, observed_on::text from public.development_observations where child_id = ${child} order by observed_on desc, created_at desc limit 30`;
    const [bal] = caps.has("finance.read") ? await tx<{ outstandingMinor: number; overdueMinor: number; creditMinor: number }[]>`
      select outstanding_minor, overdue_minor, credit_minor from public.v_child_balances where child_id = ${child}` : [];
    return { c, caps, guardians, att, obs, bal: bal ?? null, rooms: await classrooms(tx, org), plans: caps.has("enrollment.manage") ? await feePlans(tx, org) : [] };
  });
  if (!d) notFound();
  const { c, caps } = d;
  const hidden = <><input type="hidden" name="org" value={org} /><input type="hidden" name="childId" value={child} /></>;
  const active = c.enrollments.find((e) => e.status === "active" || e.status === "pending");
  return (
    <div className="space-y-6">
      <Link href={`/app/${org}/usaqlar`} className="inline-flex min-h-6 items-center gap-1 text-[13px] font-medium text-charcoal-600 hover:text-navy-800"><ChevronLeft className="size-4" aria-hidden /> Uşaqlar</Link>
      <PageHeader title={`${c.firstName} ${c.lastName}`} description={<span className="inline-flex items-center gap-2">Doğum tarixi: {fmtDate(c.birthDate)} <Status value={c.status} /></span>} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Qrup və qeydiyyat">
          <Table head={["Qrup", "Status", "Başlama", "Bitmə", ""]} empty="Qeydiyyat yoxdur.">
            {c.enrollments.map((e) => (
              <tr key={e.id}>
                <Td className="font-medium">{e.classroomName ?? "—"}</Td><Td><Status value={e.status} /></Td><Td>{fmtDate(e.startsOn)}</Td><Td>{fmtDate(e.endsOn)}</Td>
                <Td>{caps.has("enrollment.manage") && (e.status === "active" || e.status === "pending") && (
                  <ActionButton action={endEnrollmentAction} fields={{ org, enrollmentId: e.id, endsOn: bakuToday() }} confirm="Qeydiyyat bu gün bitirilsin? Yer boşalacaq.">Bitir</ActionButton>
                )}</Td>
              </tr>
            ))}
          </Table>
          {caps.has("enrollment.manage") && !active && (
            <ActionForm action={enrollChildAction} className="mt-4 grid gap-3 border-t pt-4 sm:grid-cols-2">
              {hidden}
              <FormField name="classroomId" label="Qrup">
                <NativeSelect defaultValue="">
                  <option value="">Seçin</option>
                  {d.rooms.filter((r) => r.branchId === c.branchId).map((r) => <option key={r.id} value={r.id} disabled={r.enrolled >= r.capacity}>{r.name} ({r.enrolled}/{r.capacity}){r.enrolled >= r.capacity ? " — dolu" : ""}</option>)}
                </NativeSelect>
              </FormField>
              <FormField name="feePlanId" label="Ödəniş planı" optional>
                <NativeSelect defaultValue=""><option value="">—</option>{d.plans.map((p) => <option key={p.id} value={p.id}>{p.name.az} · {formatMoney(p.amountMinor, { decimals: true })}</option>)}</NativeSelect>
              </FormField>
              <FormField name="startsOn" label="Başlama tarixi"><Input type="date" defaultValue={bakuToday()} /></FormField>
              <div className="flex items-end"><SubmitButton>Qrupa yaz</SubmitButton></div>
            </ActionForm>
          )}
        </Panel>
        <Panel title="Son davamiyyət">
          <Table head={["Tarix", "Status", "Giriş", "Çıxış"]} empty="Qeyd yoxdur.">
            {d.att.map((a) => <tr key={a.date}><Td>{fmtDate(a.date)}</Td><Td><Status value={a.status} /></Td><Td>{fmtTime(a.checkInAt)}</Td><Td>{fmtTime(a.checkOutAt)}</Td></tr>)}
          </Table>
          {d.bal && (
            <KV className="mt-4 border-t pt-4" items={[["Ödənilməmiş qalıq", <Money key="o" minor={d.bal.outstandingMinor} />], ["Gecikmiş", <Money key="v" minor={d.bal.overdueMinor} />], ["Kredit (artıq ödəniş)", <Money key="c" minor={d.bal.creditMinor} />]]} />
          )}
        </Panel>
      </div>

      <Panel title="Valideynlər və icazələr" description="Hər valideyn yalnız işarələnmiş məlumatları görür. Hesabla əlaqələndirmək üçün dəvət linki yaradın.">
        {d.guardians.length === 0 ? <Empty>Valideyn əlavə edilməyib.</Empty> : (
          <div className="space-y-4">
            {d.guardians.map((g) => (
              <div key={g.guardianId} className="rounded-lg border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-charcoal-900">{g.fullName} <span className="font-normal text-charcoal-500">· {REL[g.relationship] ?? g.relationship}{g.isPrimary ? " · əsas" : ""}</span></p>
                  <span className="text-[13px] text-charcoal-600">{g.linked ? "Hesab əlaqələndirilib" : g.pendingInvite ? "Dəvət göndərilib" : "Hesab əlaqələndirilməyib"}{!g.isActive && " · deaktiv"}</span>
                </div>
                <p className="text-[13px] text-charcoal-500">{[g.phone, g.email].filter(Boolean).join(" · ") || "Əlaqə məlumatı yoxdur"}</p>
                {caps.has("guardian.manage") && (
                  <div className="mt-3 grid gap-4 md:grid-cols-2">
                    <ActionForm action={updateGuardianLinkAction} resetOnSuccess={false} className="space-y-2">
                      {hidden}<input type="hidden" name="guardianId" value={g.guardianId} />
                      <div className="grid grid-cols-2 gap-2">
                        <CheckField name="canPickup" label="Uşağı götürə bilər" defaultChecked={g.canPickup} />
                        <CheckField name="canViewReports" label="Hesabatları görür" defaultChecked={g.canViewReports} />
                        <CheckField name="canViewFinance" label="Maliyyəni görür" defaultChecked={g.canViewFinance} />
                        <CheckField name="canMessage" label="Mesaj yaza bilər" defaultChecked={g.canMessage} />
                        <CheckField name="active" label="Aktiv əlaqə" defaultChecked={g.isActive} />
                      </div>
                      <SubmitButton size="sm" variant="outline">İcazələri saxla</SubmitButton>
                    </ActionForm>
                    {!g.linked && (
                      <ActionForm action={inviteGuardianAction} resetOnSuccess={false} className="space-y-2">
                        <input type="hidden" name="org" value={org} /><input type="hidden" name="guardianId" value={g.guardianId} />
                        <FormField name="email" label="Dəvət üçün e-poçt" optional><Input type="email" defaultValue={g.email ?? ""} /></FormField>
                        <SubmitButton size="sm" variant="outline">Dəvət linki yarat</SubmitButton>
                      </ActionForm>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        {caps.has("guardian.manage") && (
          <ActionForm action={addGuardianAction} className="mt-5 space-y-3 border-t pt-5">
            {hidden}
            <p className="text-sm font-semibold text-charcoal-900">Valideyn əlavə et</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <FormField name="fullName" label="Ad və soyad"><Input maxLength={120} /></FormField>
              <FormField name="relationship" label="Qohumluq">
                <NativeSelect defaultValue="mother">{Object.entries(REL).filter(([k]) => k !== "parent").map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect>
              </FormField>
              <FormField name="phone" label="Telefon" optional><Input type="tel" placeholder="+994501234567" /></FormField>
              <FormField name="email" label="E-poçt" optional><Input type="email" /></FormField>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              <CheckField name="isPrimary" label="Əsas əlaqə" />
              <CheckField name="isLegalGuardian" label="Qanuni nümayəndə" defaultChecked />
              <CheckField name="canPickup" label="Götürə bilər" defaultChecked />
              <CheckField name="canViewReports" label="Hesabatlar" defaultChecked />
              <CheckField name="canViewFinance" label="Maliyyə" />
              <CheckField name="canMessage" label="Mesajlar" defaultChecked />
            </div>
            <SubmitButton>Əlavə et</SubmitButton>
          </ActionForm>
        )}
      </Panel>

      {caps.has("child.read") && (
        <Panel title="İnkişaf qeydləri">
          {d.obs.length === 0 ? <Empty>Qeyd yoxdur.</Empty> : (
            <ul className="divide-y">
              {d.obs.map((o) => (
                <li key={o.id} className="py-3 text-sm">
                  <p className="text-[12px] text-charcoal-500">{fmtDate(o.observedOn)} · {KIND[o.kind] ?? o.kind}{o.level ? ` · ${o.level}` : ""} · {o.visibility === "guardians" ? "valideynlər görür" : "daxili"}</p>
                  <p className="whitespace-pre-line text-charcoal-800">{o.body}</p>
                </li>
              ))}
            </ul>
          )}
          {caps.has("development.write") && (
            <ActionForm action={addObservationAction} className="mt-4 grid gap-3 border-t pt-4 sm:grid-cols-3">
              {hidden}
              <FormField name="kind" label="Növ"><NativeSelect defaultValue="observation">{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect></FormField>
              <FormField name="observedOn" label="Tarix"><Input type="date" defaultValue={bakuToday()} /></FormField>
              <FormField name="level" label="Səviyyə" optional><Input maxLength={80} /></FormField>
              <FormField name="body" label="Qeyd" className="sm:col-span-3"><Textarea rows={3} maxLength={4000} /></FormField>
              <CheckField name="shareWithGuardians" label="Valideynlərlə paylaş" className="sm:col-span-2" />
              <div><SubmitButton>Qeydi əlavə et</SubmitButton></div>
            </ActionForm>
          )}
        </Panel>
      )}
    </div>
  );
}
