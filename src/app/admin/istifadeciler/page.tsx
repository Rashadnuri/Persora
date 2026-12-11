import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/patterns/page-header";
import { ActionForm, NativeSelect, SubmitButton } from "@/components/app/action-form";
import { Panel, Table, Td, fmtDate } from "@/components/app/kit";
import { setPlatformRoleAction } from "@/server/actions/admin";
import { db, getViewerContext, requirePlatformAdmin } from "@/server/auth/viewer";

export const metadata = { title: "İstifadəçilər" };
const ROLE: Record<string, string> = { super_admin: "Super administrator", moderator: "Moderator", support: "Dəstək" };

export default async function AdminUsers({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requirePlatformAdmin();
  const q = (await searchParams).q?.trim().slice(0, 80) || undefined;
  const ctx = (await getViewerContext())!;
  const isSuper = ctx.platformRoles.includes("super_admin");
  const like = q ? `%${q.replace(/[%_\\]/g, "\\$&")}%` : undefined;
  const rows = await db((tx) => tx<{ id: string; fullName: string | null; email: string | null; createdAt: Date; role: string | null; orgs: number; guardian: boolean }[]>`
    select p.id, p.full_name, p.email::text, p.created_at, pa.role::text,
           (select count(*)::int from public.organization_members m where m.user_id = p.id and m.status = 'active') as orgs,
           exists (select 1 from public.guardians g where g.user_id = p.id) as guardian
    from public.profiles p left join public.platform_admins pa on pa.user_id = p.id
    ${like ? tx`where p.email ilike ${like} or p.full_name ilike ${like}` : tx``}
    order by p.created_at desc limit 200`);
  return (
    <div className="space-y-6">
      <PageHeader title="İstifadəçilər" description="Platforma rollarını yalnız super administrator dəyişə bilər; öz rolunuzu dəyişmək mümkün deyil. Uşaq və ailə məlumatları burada göstərilmir." />
      <form method="get" className="flex gap-2"><Input name="q" defaultValue={q} placeholder="E-poçt və ya ad" className="max-w-72" aria-label="Axtarış" /><Button type="submit" variant="outline">Axtar</Button></form>
      <Panel>
        <Table head={["Ad", "E-poçt", "Qeydiyyat", "Təşkilatlar", "Platforma rolu"]} empty="İstifadəçi tapılmadı.">
          {rows.map((u) => (
            <tr key={u.id}>
              <Td className="font-medium">{u.fullName ?? "—"}</Td><Td>{u.email}</Td><Td>{fmtDate(u.createdAt)}</Td><Td>{u.orgs}</Td>
              <Td>
                {isSuper && u.id !== ctx.user.id ? (
                  <ActionForm action={setPlatformRoleAction} resetOnSuccess={false} className="flex items-center gap-2">
                    <input type="hidden" name="userId" value={u.id} />
                    <NativeSelect name="role" defaultValue={u.role ?? "none"} aria-label="Rol" className="w-48"><option value="none">Yoxdur</option>{Object.entries(ROLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect>
                    <SubmitButton size="sm" variant="outline">Saxla</SubmitButton>
                  </ActionForm>
                ) : (u.role ? ROLE[u.role] : "—")}
              </Td>
            </tr>
          ))}
        </Table>
      </Panel>
    </div>
  );
}
