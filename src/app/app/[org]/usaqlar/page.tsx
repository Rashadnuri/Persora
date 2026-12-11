import Link from "next/link";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/patterns/page-header";
import { ActionForm, NativeSelect, SubmitButton } from "@/components/app/action-form";
import { FormField } from "@/components/app/form-field";
import { Panel, Status, Table, Td, fmtDate } from "@/components/app/kit";
import { createChildAction } from "@/server/actions/org";
import { db } from "@/server/auth/viewer";
import { listChildren } from "@/server/repositories/children";
import { branches, classrooms, orgCapabilities } from "@/server/queries/org";
import { requireOrgCap } from "@/server/auth/org-access";

export const metadata = { title: "Uşaqlar" };
const PAGE = 25;

export default async function ChildrenPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { org } = await params;
  await requireOrgCap(org, "child.read");
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.s) || 1);
  const status = ["applicant", "active", "graduated", "withdrawn"].includes(sp.status ?? "") ? sp.status : undefined;
  const classroomId = /^[0-9a-f-]{36}$/i.test(sp.qrup ?? "") ? sp.qrup : undefined;
  const q = sp.q?.slice(0, 80) || undefined;
  const d = await db(async (tx) => ({
    rows: await listChildren(tx, org, { page, pageSize: PAGE, q, status, classroomId, sort: { key: "first_name", dir: "asc" } }),
    caps: await orgCapabilities(tx, org), branches: await branches(tx, org), rooms: await classrooms(tx, org),
  }));
  const total = d.rows[0]?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const qs = (p: number) => `?${new URLSearchParams({ ...(q ? { q } : {}), ...(status ? { status } : {}), ...(classroomId ? { qrup: classroomId } : {}), s: String(p) })}`;
  return (
    <div className="space-y-6">
      <PageHeader title="Uşaqlar" description={`${total} uşaq. Siyahı yalnız sizin görmə icazəniz olan uşaqları göstərir.`} />
      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <Panel>
          <form className="mb-4 grid gap-2 sm:grid-cols-[1fr_160px_180px_auto]" method="get">
            <Input name="q" defaultValue={q} placeholder="Ad və ya soyad" aria-label="Axtarış" />
            <NativeSelect name="status" defaultValue={status ?? ""} aria-label="Status">
              <option value="">Bütün statuslar</option><option value="applicant">Namizəd</option><option value="active">Aktiv</option>
              <option value="graduated">Məzun</option><option value="withdrawn">Ayrılıb</option>
            </NativeSelect>
            <NativeSelect name="qrup" defaultValue={classroomId ?? ""} aria-label="Qrup">
              <option value="">Bütün qruplar</option>{d.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </NativeSelect>
            <Button type="submit" variant="outline">Süz</Button>
          </form>
          <Table head={["Ad", "Doğum tarixi", "Qrup", "Status"]} empty="Uşaq tapılmadı.">
            {d.rows.map((c) => (
              <tr key={c.id}>
                <Td className="font-medium"><Link className="hover:underline" href={`/app/${org}/usaqlar/${c.id}`}>{c.firstName} {c.lastName}</Link></Td>
                <Td>{fmtDate(c.birthDate)}</Td><Td>{c.classroomName ?? "—"}</Td><Td><Status value={c.status} /></Td>
              </tr>
            ))}
          </Table>
          {pages > 1 && (
            <nav className="mt-4 flex items-center justify-between text-sm" aria-label="Səhifələr">
              {page > 1 ? <Link className="font-medium text-forest-700 hover:underline" href={qs(page - 1)}>Əvvəlki</Link> : <span />}
              <span className="text-charcoal-500">{page} / {pages}</span>
              {page < pages ? <Link className="font-medium text-forest-700 hover:underline" href={qs(page + 1)}>Növbəti</Link> : <span />}
            </nav>
          )}
        </Panel>
        {d.caps.has("child.manage") && (
          <Panel title="Uşaq qeydiyyatı" description="Uşaq namizəd kimi yaradılır; qrupa yazıldıqda aktiv olur.">
            <ActionForm action={createChildAction} className="space-y-3">
              <input type="hidden" name="org" value={org} />
              <FormField name="branchId" label="Filial">
                <NativeSelect defaultValue={d.branches[0]?.id}>{d.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</NativeSelect>
              </FormField>
              <div className="grid grid-cols-2 gap-3">
                <FormField name="firstName" label="Ad"><Input maxLength={80} /></FormField>
                <FormField name="lastName" label="Soyad"><Input maxLength={80} /></FormField>
              </div>
              <FormField name="patronymic" label="Ata adı" optional><Input maxLength={80} /></FormField>
              <div className="grid grid-cols-2 gap-3">
                <FormField name="birthDate" label="Doğum tarixi"><Input type="date" /></FormField>
                <FormField name="gender" label="Cins" optional>
                  <NativeSelect defaultValue=""><option value="">—</option><option value="female">Qız</option><option value="male">Oğlan</option></NativeSelect>
                </FormField>
              </div>
              <SubmitButton pendingLabel="Yaradılır…">Uşağı əlavə et</SubmitButton>
            </ActionForm>
          </Panel>
        )}
      </div>
    </div>
  );
}
