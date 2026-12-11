import Link from "next/link";
import { PageHeader } from "@/components/patterns/page-header";
import { ActionForm, SubmitButton } from "@/components/app/action-form";
import { Panel, fmtDateTime } from "@/components/app/kit";
import { NOTIFICATION_CATEGORIES, notificationText } from "@/lib/notifications";
import { markAllReadAction, savePreferencesAction } from "@/server/actions/portal";
import { db, requireViewer } from "@/server/auth/viewer";

export async function NotificationsView({ path }: { path: string }) {
  const actor = await requireViewer(path);
  const { rows, prefs } = await db(async (tx) => ({
    rows: await tx<{ id: string; titleKey: string; params: unknown; link: string | null; readAt: Date | null; createdAt: Date }[]>`
      select id, title_key, params, link, read_at, created_at from public.notifications order by created_at desc limit 100`,
    prefs: await tx<{ category: string; channel: string; enabled: boolean }[]>`
      select category, channel::text, enabled from public.notification_preferences where user_id = ${actor.userId}`,
  }));
  const pref = (c: string, ch: string, dflt: boolean) => prefs.find((p) => p.category === c && p.channel === ch)?.enabled ?? dflt;
  const unread = rows.filter((r) => !r.readAt).length;
  return (
    <div className="space-y-6">
      <PageHeader title="Bildirişlər" description={`${unread} oxunmamış`} actions={unread > 0 ? (
        <ActionForm action={markAllReadAction} resetOnSuccess={false} hideMessage><SubmitButton variant="outline" size="sm">Hamısını oxunmuş et</SubmitButton></ActionForm>
      ) : null} />
      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Panel>
          {rows.length === 0 ? <p className="text-sm text-charcoal-500">Bildiriş yoxdur.</p> : (
            <ul className="divide-y">
              {rows.map((n) => {
                const t = notificationText(n.titleKey, n.params);
                const inner = (
                  <>
                    <span className={n.readAt ? "text-charcoal-700" : "font-semibold text-charcoal-900"}>{!n.readAt && <span className="mr-2 inline-block size-2 rounded-full bg-forest-600" aria-label="oxunmamış" />}{t.title}</span>
                    {t.body && <span className="block text-[13px] text-charcoal-500">{t.body}</span>}
                    <span className="block text-[12px] text-charcoal-500">{fmtDateTime(n.createdAt)}</span>
                  </>
                );
                return <li key={n.id} className="py-2.5 text-sm">{n.link ? <Link href={n.link} className="block hover:underline">{inner}</Link> : inner}</li>;
              })}
            </ul>
          )}
        </Panel>
        <Panel title="Ayarlar" description="Sayt daxilində bildirişlər standart olaraq açıqdır; e-poçt istəyə bağlıdır.">
          <ActionForm action={savePreferencesAction} resetOnSuccess={false} className="space-y-3">
            <table className="w-full text-sm">
              <thead><tr className="text-[12px] text-charcoal-500"><th className="py-1 text-left font-medium">Kateqoriya</th><th className="py-1 font-medium">Saytda</th><th className="py-1 font-medium">E-poçt</th></tr></thead>
              <tbody>
                {NOTIFICATION_CATEGORIES.map((c) => (
                  <tr key={c.key} className="border-t">
                    <td className="py-2 pr-2">{c.label}</td>
                    <td className="text-center"><input type="checkbox" name={`${c.key}:in_app`} defaultChecked={pref(c.key, "in_app", true)} aria-label={`${c.label}: saytda`} className="size-4 accent-forest-700" /></td>
                    <td className="text-center"><input type="checkbox" name={`${c.key}:email`} defaultChecked={pref(c.key, "email", false)} aria-label={`${c.label}: e-poçt`} className="size-4 accent-forest-700" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-[12px] text-charcoal-500">E-poçt bildirişləri növbəyə yazılır; göndərmə xidməti qoşulduqda çatdırılır.</p>
            <SubmitButton size="sm">Yadda saxla</SubmitButton>
          </ActionForm>
        </Panel>
      </div>
    </div>
  );
}
