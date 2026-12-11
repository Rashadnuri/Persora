import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/patterns/page-header";
import { ActionButton, ActionForm, CheckField, NativeSelect, SubmitButton } from "@/components/app/action-form";
import { FormField } from "@/components/app/form-field";
import { Empty, Panel, Status, Table, Td, fmtDate } from "@/components/app/kit";
import { assignRoleAction, inviteStaffAction, removeMemberAction, revokeInvitationAction, revokeRoleAction, saveTeacherAction } from "@/server/actions/org";
import { db, requireViewer } from "@/server/auth/viewer";
import { listInvitations, listMembers } from "@/server/repositories/organizations";
import { activeMembers, branches, orgCapabilities } from "@/server/queries/org";
import { requireOrgCap } from "@/server/auth/org-access";

export const metadata = { title: "Komanda" };
const ROLES: [string, string][] = [["owner", "Sahib"], ["admin", "Administrator"], ["branch_manager", "Filial müdiri"], ["admissions", "Qəbul"], ["accountant", "Mühasib"], ["teacher", "Müəllim"], ["assistant", "Köməkçi"]];
const ROLE = Object.fromEntries(ROLES);

export default async function TeamPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  await requireOrgCap(org, "staff.read");
  const actor = await requireViewer(`/app/${org}/komanda`);
  const d = await db(async (tx) => {
    const caps = await orgCapabilities(tx, org);
    const manage = caps.has("staff.manage");
    return {
      caps, members: await listMembers(tx, org, 1, 200), branches: await branches(tx, org),
      invitations: manage ? (await listInvitations(tx, org)).filter((i) => i.kind === "staff") : [],
      pickable: manage ? await activeMembers(tx, org) : [],
      teachers: await tx<{ id: string; fullName: string; position: string; branchId: string; email: string | null; phone: string | null;
        bio: { az?: string }; memberId: string | null; consent: boolean; employmentStatus: string }[]>`
        select id, full_name, position, branch_id, email::text, phone, bio, member_id, public_profile_consent_at is not null as consent, employment_status::text
        from public.teachers where organization_id = ${org} and deleted_at is null order by full_name`,
    };
  });
  const manage = d.caps.has("staff.manage");
  const branchName = new Map(d.branches.map((b) => [b.id, b.name]));
  const hidden = <input type="hidden" name="org" value={org} />;
  const teacherForm = (t?: (typeof d.teachers)[number]) => (
    <ActionForm action={saveTeacherAction} resetOnSuccess={!t} className="grid gap-3 sm:grid-cols-2">
      {hidden}{t && <input type="hidden" name="teacherId" value={t.id} />}
      <FormField scope={t?.id ?? "new"} name="fullName" label="Ad və soyad"><Input maxLength={120} defaultValue={t?.fullName} /></FormField>
      <FormField scope={t?.id ?? "new"} name="position" label="Vəzifə"><Input maxLength={80} defaultValue={t?.position ?? "Müəllim"} /></FormField>
      <FormField scope={t?.id ?? "new"} name="branchId" label="Filial"><NativeSelect defaultValue={t?.branchId ?? d.branches[0]?.id}>{d.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</NativeSelect></FormField>
      <FormField scope={t?.id ?? "new"} name="memberId" label="Platforma hesabı" optional>
        <NativeSelect defaultValue={t?.memberId ?? ""}><option value="">—</option>{d.pickable.map((m) => <option key={m.memberId} value={m.memberId}>{m.name ?? m.email}</option>)}</NativeSelect>
      </FormField>
      <FormField scope={t?.id ?? "new"} name="email" label="E-poçt" optional><Input type="email" defaultValue={t?.email ?? ""} /></FormField>
      <FormField scope={t?.id ?? "new"} name="phone" label="Telefon" optional><Input type="tel" placeholder="+994501234567" defaultValue={t?.phone ?? ""} /></FormField>
      <FormField scope={t?.id ?? "new"} name="bio" label="Qısa bioqrafiya (ictimai profildə)" optional className="sm:col-span-2"><Textarea rows={2} maxLength={1500} defaultValue={t?.bio?.az ?? ""} /></FormField>
      <CheckField name="publicConsent" className="sm:col-span-2" defaultChecked={t?.consent}
        label="Müəllim adının, vəzifəsinin və bioqrafiyasının bazar profilində göstərilməsinə yazılı razılıq verib. Əlaqə məlumatları heç vaxt ictimai göstərilmir." />
      <div><SubmitButton size="sm">{t ? "Yadda saxla" : "Müəllim əlavə et"}</SubmitButton></div>
    </ActionForm>
  );
  return (
    <div className="space-y-6">
      <PageHeader title="Komanda" description="Əməkdaşlar, rollar və dəvətlər. Rollar filial səviyyəsində məhdudlaşdırıla bilər; müəllim və köməkçilər yalnız təyin olunduqları qrupları görür." />
      <Panel title="Əməkdaşlar">
        <Table head={["Ad", "E-poçt", "Rollar", ""]} empty="Əməkdaş yoxdur.">
          {d.members.map((m) => (
            <tr key={m.memberId}>
              <Td className="font-medium">{m.fullName ?? "—"}{m.userId === actor.userId && <span className="text-charcoal-500"> (siz)</span>}</Td>
              <Td>{m.email}</Td>
              <Td>
                <ul className="space-y-1">
                  {m.roles.map((r) => (
                    <li key={r.id} className="flex items-center gap-2 text-sm">
                      {ROLE[r.role] ?? r.role}{r.branchId && <span className="text-charcoal-500">· {branchName.get(r.branchId)}</span>}
                      {manage && <ActionButton action={revokeRoleAction} fields={{ org, memberRoleId: r.id }} confirm="Rol götürülsün?" variant="ghost">Götür</ActionButton>}
                    </li>
                  ))}
                </ul>
                {manage && (
                  <ActionForm action={assignRoleAction} className="mt-2 flex flex-wrap items-end gap-2">
                    {hidden}<input type="hidden" name="memberId" value={m.memberId} />
                    <NativeSelect name="role" defaultValue="teacher" aria-label="Rol" className="w-40">{ROLES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect>
                    <NativeSelect name="branchId" defaultValue="" aria-label="Filial" className="w-40"><option value="">Bütün filiallar</option>{d.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</NativeSelect>
                    <SubmitButton size="sm" variant="outline">Rol əlavə et</SubmitButton>
                  </ActionForm>
                )}
              </Td>
              <Td>{manage && m.userId !== actor.userId && <ActionButton action={removeMemberAction} fields={{ org, memberId: m.memberId }} confirm="Əməkdaş təşkilatdan çıxarılsın? Bütün girişi dərhal bağlanacaq.">Çıxar</ActionButton>}</Td>
            </tr>
          ))}
        </Table>
      </Panel>
      {manage && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Əməkdaş dəvət et" description="Dəvət linki yaradılır; onu əməkdaşa özünüz göndərin. Link yalnız həmin e-poçtla daxil olan hesab üçün işləyir.">
            <ActionForm action={inviteStaffAction} resetOnSuccess={false} className="grid gap-3 sm:grid-cols-2">
              {hidden}
              <FormField name="email" label="E-poçt" className="sm:col-span-2"><Input type="email" /></FormField>
              <FormField name="role" label="Rol"><NativeSelect defaultValue="teacher">{ROLES.filter(([k]) => k !== "owner").map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect></FormField>
              <FormField name="branchId" label="Filial" optional><NativeSelect defaultValue=""><option value="">Bütün filiallar</option>{d.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</NativeSelect></FormField>
              <div><SubmitButton>Dəvət yarat</SubmitButton></div>
            </ActionForm>
          </Panel>
          <Panel title="Dəvətlər">
            <Table head={["E-poçt", "Rol", "Status", "Bitmə", ""]} empty="Dəvət yoxdur.">
              {d.invitations.map((i) => (
                <tr key={i.id}><Td>{i.email}</Td><Td>{i.role ? ROLE[i.role] : "—"}</Td><Td><Status value={i.status} /></Td><Td>{fmtDate(i.expiresAt)}</Td>
                  <Td>{i.status === "pending" && <ActionButton action={revokeInvitationAction} fields={{ org, invitationId: i.id }} confirm="Dəvət ləğv edilsin?">Ləğv et</ActionButton>}</Td></tr>
              ))}
            </Table>
          </Panel>
        </div>
      )}
      <Panel title="Müəllim profilləri" description="Bazar profilində yalnız razılığı qeyd olunmuş müəllimlərin adı, vəzifəsi və bioqrafiyası göstərilir.">
        {d.teachers.length === 0 && <Empty>Müəllim profili yoxdur.</Empty>}
        <div className="space-y-3">
          {d.teachers.map((t) => manage ? (
            <details key={t.id} className="rounded-lg border p-3">
              <summary className="cursor-pointer text-sm font-medium">{t.fullName} <span className="font-normal text-charcoal-500">· {t.position} · {branchName.get(t.branchId)} · {t.consent ? "ictimai profil razılığı var" : "ictimai göstərilmir"}</span></summary>
              <div className="mt-3">{teacherForm(t)}</div>
            </details>
          ) : (
            <p key={t.id} className="text-sm">{t.fullName} <span className="text-charcoal-500">· {t.position}</span></p>
          ))}
        </div>
        {manage && <div className="mt-5 border-t pt-5"><p className="mb-3 text-sm font-semibold">Yeni müəllim</p>{teacherForm()}</div>}
      </Panel>
    </div>
  );
}
