import Link from "next/link";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/patterns/page-header";
import { ActionButton, ActionForm, CheckField, NativeSelect, SubmitButton } from "@/components/app/action-form";
import { FormField, RequestKey } from "@/components/app/form-field";
import { Empty, Money, Panel, Stat, Status, Table, Td, bakuToday, fmtDate } from "@/components/app/kit";
import { PageTabs, ReasonDisclosure } from "@/components/app/page-tabs";
import {
  confirmPaymentAction, createFeePlanAction, createInvoiceAction, createPaymentMethodAction, discardDraftAction, generateMonthlyAction,
  issueInvoiceAction, queueRemindersAction, recordPaymentAction, rejectPaymentAction, voidInvoiceAction, voidPaymentAction,
} from "@/server/actions/org";
import { db } from "@/server/auth/viewer";
import { listBalances, listInvoices, listPayments } from "@/server/repositories/finance";
import { branches, childPicker, feePlans, orgCapabilities, paymentMethods } from "@/server/queries/org";
import { formatMoney } from "@/lib/format";
import { requireOrgCap } from "@/server/auth/org-access";

export const metadata = { title: "Maliyyə" };
const PAGE = 30;
const FREQ: Record<string, string> = { monthly: "Aylıq", quarterly: "Rüblük", termly: "Semestr", annual: "İllik", one_time: "Birdəfəlik", custom: "Digər" };
const METHOD: Record<string, string> = { cash: "Nağd", bank_transfer: "Bank köçürməsi", card_external: "Kart (bağçanın terminalı)", other: "Digər" };

export default async function FinancePage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { org } = await params;
  await requireOrgCap(org, "finance.read");
  const sp = await searchParams;
  const tab = ["hesablar", "odenisler", "balanslar", "ayarlar"].includes(sp.tab ?? "") ? sp.tab! : "hesablar";
  const status = sp.status && /^[a-z_]+$/.test(sp.status) ? sp.status : undefined;
  const page = Math.max(1, Number(sp.s) || 1);
  const d = await db(async (tx) => {
    const caps = await orgCapabilities(tx, org);
    const kids = await childPicker(tx, org);
    const methods = await paymentMethods(tx, org);
    const [totals] = await tx<{ outstanding: number; overdue: number; pending: number }[]>`
      select coalesce(sum(outstanding_minor),0)::bigint as outstanding, coalesce(sum(overdue_minor),0)::bigint as overdue,
             coalesce(sum(pending_confirmation_minor),0)::bigint as pending from public.v_child_balances where organization_id = ${org}`;
    const base = { caps, kids, methods, totals: totals!, branches: await branches(tx, org) };
    if (tab === "hesablar") return { ...base, invoices: await listInvoices(tx, org, { page, pageSize: PAGE, status, sort: { key: "created_at", dir: "desc" } }) };
    if (tab === "odenisler") {
      const payments = await listPayments(tx, org, { page, pageSize: PAGE, status, sort: { key: "created_at", dir: "desc" } });
      const open = await tx<{ id: string; number: string | null; childName: string; balanceMinor: number }[]>`
        select i.id, i.number, c.first_name || ' ' || c.last_name as child_name, i.balance_minor
        from public.invoices i join public.children c on c.id = i.child_id
        where i.organization_id = ${org} and i.status = 'issued' and i.balance_minor > 0 order by i.due_date limit 300`;
      return { ...base, payments, open };
    }
    if (tab === "balanslar") return { ...base, balances: await listBalances(tx, org, { page, pageSize: PAGE, onlyOverdue: sp.overdue === "1", sort: { key: "outstanding_minor", dir: "desc" } }) };
    return { ...base, plans: await feePlans(tx, org) };
  });
  const { caps } = d;
  const kidName = new Map(d.kids.map((k) => [k.id, k.name]));
  const base = `/app/${org}/maliyye`;
  const hidden = <input type="hidden" name="org" value={org} />;
  const rows = "invoices" in d ? d.invoices : "payments" in d ? d.payments : "balances" in d ? d.balances : [];
  const total = (rows[0] as { total?: number } | undefined)?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const qs = (p: number) => `${base}?${new URLSearchParams({ tab, ...(status ? { status } : {}), ...(sp.overdue ? { overdue: sp.overdue } : {}), s: String(p) })}`;
  return (
    <div className="space-y-6">
      <PageHeader title="Maliyyə" description="Platforma pul qəbul etmir: ödənişlər bağçaya birbaşa edilir, burada yalnız əməkdaş təsdiqlədikdən sonra nəzərə alınır." />
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Ödənilməmiş qalıq" value={<Money minor={d.totals.outstanding} />} />
        <Stat label="Gecikmiş" value={<Money minor={d.totals.overdue} />} tone={d.totals.overdue ? "danger" : "default"} />
        <Stat label="Təsdiq gözləyən" value={<Money minor={d.totals.pending} />} tone={d.totals.pending ? "warning" : "default"} />
      </div>
      <PageTabs active={tab} tabs={[
        { key: "hesablar", href: `${base}?tab=hesablar`, label: "Hesablar" }, { key: "odenisler", href: `${base}?tab=odenisler`, label: "Ödənişlər" },
        { key: "balanslar", href: `${base}?tab=balanslar`, label: "Balanslar" }, { key: "ayarlar", href: `${base}?tab=ayarlar`, label: "Planlar və üsullar" },
      ]} />

      {"invoices" in d && (
        <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
          <Panel>
            <form method="get" className="mb-3 flex gap-2"><input type="hidden" name="tab" value="hesablar" />
              <NativeSelect name="status" defaultValue={status ?? ""} aria-label="Status" className="max-w-56">
                <option value="">Bütün hesablar</option>{["draft", "open", "partially_paid", "overdue", "paid", "void"].map((s) => <option key={s} value={s}>{STATUS_AZ[s]}</option>)}
              </NativeSelect>
              <button type="submit" className="rounded-md border px-3 text-sm font-medium hover:bg-accent">Süz</button>
            </form>
            <Table head={["Nömrə", "Uşaq", "Son tarix", "Məbləğ", "Ödənilib", "Qalıq", "Status", ""]} empty="Hesab yoxdur.">
              {d.invoices.map((i) => (
                <tr key={i.id}>
                  <Td className="font-medium whitespace-nowrap">{i.number ?? "Qaralama"}</Td><Td>{i.childName}</Td><Td>{fmtDate(i.dueDate)}</Td>
                  <Td><Money minor={i.totalMinor} /></Td><Td><Money minor={i.paidMinor} /></Td><Td><Money minor={i.balanceMinor} /></Td>
                  <Td><Status value={i.displayStatus} /></Td>
                  <Td className="whitespace-nowrap">
                    <span className="flex flex-wrap gap-1.5">
                      {i.status === "draft" && caps.has("finance.invoice.issue") && <ActionButton action={issueInvoiceAction} fields={{ org, invoiceId: i.id }} variant="primary">Təqdim et</ActionButton>}
                      {i.status === "draft" && caps.has("finance.invoice.manage") && <ActionButton action={discardDraftAction} fields={{ org, invoiceId: i.id }} confirm="Qaralama silinsin?">Sil</ActionButton>}
                      {i.status === "issued" && i.paidMinor === 0 && caps.has("finance.invoice.manage") && (
                        <ReasonDisclosure label="Ləğv et">
                          <ActionForm action={voidInvoiceAction} className="space-y-2">{hidden}<input type="hidden" name="invoiceId" value={i.id} />
                            <FormField name="reason" label="Səbəb"><Input maxLength={500} /></FormField><SubmitButton size="sm" variant="destructive">Ləğv et</SubmitButton>
                          </ActionForm>
                        </ReasonDisclosure>
                      )}
                    </span>
                  </Td>
                </tr>
              ))}
            </Table>
          </Panel>
          {caps.has("finance.invoice.manage") && (
            <div className="space-y-4">
              <Panel title="Yeni hesab">
                <ActionForm action={createInvoiceAction} className="space-y-3">{hidden}
                  <FormField name="childId" label="Uşaq"><NativeSelect defaultValue=""><option value="">Seçin</option>{d.kids.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</NativeSelect></FormField>
                  <FormField name="description" label="Təsvir"><Input maxLength={200} placeholder="Məs. Dekabr ayı təhsil haqqı" /></FormField>
                  <div className="grid grid-cols-2 gap-3">
                    <FormField name="amount" label="Məbləğ (AZN)"><Input inputMode="decimal" placeholder="400" /></FormField>
                    <FormField name="dueDate" label="Son ödəmə tarixi"><Input type="date" /></FormField>
                  </div>
                  <FormField name="kind" label="Növ"><NativeSelect defaultValue="tuition"><option value="tuition">Təhsil haqqı</option><option value="fee">Əlavə ödəniş</option></NativeSelect></FormField>
                  {caps.has("finance.invoice.issue") && <CheckField name="issue" label="Dərhal təqdim et (nömrə verilir, valideynə bildiriş gedir)" defaultChecked />}
                  <SubmitButton>Hesab yarat</SubmitButton>
                </ActionForm>
              </Panel>
              <Panel title="Aylıq hesabların yaradılması" description="Aktiv qeydiyyatı və ödəniş planı olan uşaqlar üçün. Təkrar işə salmaq eyni ay üçün dublikat yaratmır.">
                <ActionForm action={generateMonthlyAction} className="space-y-3">{hidden}
                  <FormField name="month" label="Ay"><Input type="month" defaultValue={bakuToday().slice(0, 7)} /></FormField>
                  {caps.has("finance.invoice.issue") && <CheckField name="issue" label="Yaradılan hesabları təqdim et" />}
                  <SubmitButton variant="outline">Yarat</SubmitButton>
                </ActionForm>
              </Panel>
              {caps.has("finance.invoice.issue") && (
                <Panel title="Ödəniş xatırlatmaları" description="Son ödəmə tarixinə 3 gün qalan, qalığı olan hesablar üçün maliyyəni görə bilən valideynlərə bildiriş. Hər hesab üçün bir dəfə.">
                  <ActionForm action={queueRemindersAction} resetOnSuccess={false}>{hidden}<SubmitButton variant="outline" size="sm">Xatırlatmaları göndər</SubmitButton></ActionForm>
                </Panel>
              )}
            </div>
          )}
        </div>
      )}

      {"payments" in d && (
        <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
          <Panel>
            <form method="get" className="mb-3 flex gap-2"><input type="hidden" name="tab" value="odenisler" />
              <NativeSelect name="status" defaultValue={status ?? ""} aria-label="Status" className="max-w-56">
                <option value="">Bütün ödənişlər</option>{["pending_confirmation", "confirmed", "rejected", "voided"].map((s) => <option key={s} value={s}>{STATUS_AZ[s]}</option>)}
              </NativeSelect>
              <button type="submit" className="rounded-md border px-3 text-sm font-medium hover:bg-accent">Süz</button>
            </form>
            <Table head={["Tarix", "Uşaq", "Məbləğ", "Üsul", "Qəbz / istinad", "Status", ""]} empty="Ödəniş yoxdur.">
              {d.payments.map((p) => (
                <tr key={p.id}>
                  <Td className="whitespace-nowrap">{fmtDate(p.paidOn)}</Td><Td>{p.childId ? kidName.get(p.childId) ?? "—" : "—"}</Td>
                  <Td><Money minor={p.amountMinor} /></Td><Td>{METHOD[p.methodKind] ?? p.methodKind}{p.reportedByGuardian && <span className="block text-[12px] text-charcoal-500">valideyn bildirib</span>}</Td>
                  <Td className="text-[13px]">{p.receiptNumber ?? "—"}{p.externalReference && <span className="block text-charcoal-500">{p.externalReference}</span>}</Td>
                  <Td><Status value={p.status} />{p.rejectedReason && <span className="block text-[12px] text-charcoal-500">{p.rejectedReason}</span>}{p.voidReason && <span className="block text-[12px] text-charcoal-500">{p.voidReason}</span>}</Td>
                  <Td className="whitespace-nowrap">
                    <span className="flex flex-wrap gap-1.5">
                      {p.status === "pending_confirmation" && caps.has("finance.payment.confirm") && <>
                        <ActionButton action={confirmPaymentAction} fields={{ org, paymentId: p.id }} variant="primary" confirm="Pul bağçaya daxil olubmu? Təsdiqdən sonra balans yenilənir.">Təsdiqlə</ActionButton>
                        <ReasonDisclosure label="Rədd et">
                          <ActionForm action={rejectPaymentAction} className="space-y-2">{hidden}<input type="hidden" name="paymentId" value={p.id} />
                            <FormField name="reason" label="Səbəb"><Input maxLength={500} /></FormField><SubmitButton size="sm" variant="destructive">Rədd et</SubmitButton>
                          </ActionForm>
                        </ReasonDisclosure>
                      </>}
                      {p.status === "confirmed" && caps.has("finance.payment.confirm") && (
                        <ReasonDisclosure label="Ləğv et">
                          <ActionForm action={voidPaymentAction} className="space-y-2">{hidden}<input type="hidden" name="paymentId" value={p.id} />
                            <FormField name="reason" label="Səbəb"><Input maxLength={500} /></FormField><SubmitButton size="sm" variant="destructive">Ödənişi ləğv et</SubmitButton>
                          </ActionForm>
                        </ReasonDisclosure>
                      )}
                    </span>
                  </Td>
                </tr>
              ))}
            </Table>
          </Panel>
          {caps.has("finance.payment.record") && (
            <Panel title="Ödənişi qeydə al" description="Bağçada qəbul edilmiş nağd və ya bank ödənişi. Qeydə alınan ödəniş dərhal təsdiqlənmiş sayılır və qəbz nömrəsi verilir.">
              {d.methods.length === 0 ? <Empty>Əvvəlcə “Planlar və üsullar” bölməsində ödəniş üsulu əlavə edin.</Empty> : (
                <ActionForm action={recordPaymentAction} className="space-y-3">{hidden}<RequestKey />
                  <FormField name="childId" label="Uşaq"><NativeSelect defaultValue=""><option value="">Seçin</option>{d.kids.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</NativeSelect></FormField>
                  <FormField name="invoiceId" label="Hesab" optional hint="Seçilməzsə, məbləğ kredit kimi qalır.">
                    <NativeSelect defaultValue=""><option value="">—</option>{d.open.map((i) => <option key={i.id} value={i.id}>{i.number} · {i.childName} · qalıq {formatMoney(i.balanceMinor, { decimals: true })}</option>)}</NativeSelect>
                  </FormField>
                  <div className="grid grid-cols-2 gap-3">
                    <FormField name="amount" label="Məbləğ (AZN)"><Input inputMode="decimal" placeholder="150" /></FormField>
                    <FormField name="paidOn" label="Tarix"><Input type="date" defaultValue={bakuToday()} /></FormField>
                  </div>
                  <FormField name="methodId" label="Üsul"><NativeSelect defaultValue={d.methods[0]!.id}>{d.methods.map((m) => <option key={m.id} value={m.id}>{m.label.az ?? METHOD[m.kind]}</option>)}</NativeSelect></FormField>
                  <FormField name="reference" label="İstinad" optional><Input maxLength={120} /></FormField>
                  <SubmitButton>Qeydə al</SubmitButton>
                </ActionForm>
              )}
            </Panel>
          )}
        </div>
      )}

      {"balances" in d && (
        <Panel actions={<Link className="inline-flex min-h-6 items-center text-sm font-medium text-forest-700 hover:underline" href={sp.overdue === "1" ? `${base}?tab=balanslar` : `${base}?tab=balanslar&overdue=1`}>{sp.overdue === "1" ? "Hamısını göstər" : "Yalnız gecikmişlər"}</Link>}>
          <Table head={["Uşaq", "Qalıq", "Gecikmiş", "Kredit", "Təsdiq gözləyən"]} empty="Məlumat yoxdur.">
            {d.balances.map((b) => (
              <tr key={b.childId}><Td className="font-medium"><Link className="hover:underline" href={`/app/${org}/usaqlar/${b.childId}`}>{b.childName}</Link></Td>
                <Td><Money minor={b.outstandingMinor} /></Td><Td><Money minor={b.overdueMinor} className={b.overdueMinor ? "text-danger-700" : ""} /></Td>
                <Td><Money minor={b.creditMinor} /></Td><Td><Money minor={b.pendingConfirmationMinor} /></Td></tr>
            ))}
          </Table>
        </Panel>
      )}

      {"plans" in d && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Ödəniş planları">
            <Table head={["Ad", "Məbləğ", "Dövr", "Ödəmə günü"]} empty="Plan yoxdur.">
              {d.plans.map((p) => <tr key={p.id}><Td className="font-medium">{p.name.az}</Td><Td><Money minor={p.amountMinor} /></Td><Td>{FREQ[p.frequency] ?? p.frequency}</Td><Td>{p.dueDay ?? "—"}</Td></tr>)}
            </Table>
            {caps.has("finance.settings.manage") && (
              <ActionForm action={createFeePlanAction} className="mt-4 grid gap-3 border-t pt-4 sm:grid-cols-2">{hidden}
                <FormField name="name" label="Ad"><Input maxLength={120} /></FormField>
                <FormField name="amount" label="Məbləğ (AZN)"><Input inputMode="decimal" /></FormField>
                <FormField name="frequency" label="Dövr"><NativeSelect defaultValue="monthly">{Object.entries(FREQ).filter(([k]) => k !== "custom").map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect></FormField>
                <FormField name="dueDay" label="Ödəmə günü (1–28)" optional><Input type="number" min={1} max={28} /></FormField>
                <FormField name="branchId" label="Filial" optional><NativeSelect defaultValue=""><option value="">Bütün filiallar</option>{d.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</NativeSelect></FormField>
                <div className="flex items-end"><SubmitButton>Plan əlavə et</SubmitButton></div>
              </ActionForm>
            )}
          </Panel>
          <Panel title="Ödəniş üsulları" description="Valideynlərə göstərilir. Platforma ödəniş qəbul etmir.">
            <ul className="divide-y text-sm">{d.methods.map((m) => <li key={m.id} className="py-2">{m.label.az} <span className="text-charcoal-500">· {METHOD[m.kind]}</span></li>)}</ul>
            {d.methods.length === 0 && <Empty>Üsul yoxdur.</Empty>}
            {caps.has("finance.settings.manage") && (
              <ActionForm action={createPaymentMethodAction} className="mt-4 grid gap-3 border-t pt-4 sm:grid-cols-2">{hidden}
                <FormField name="kind" label="Növ"><NativeSelect defaultValue="cash">{Object.entries(METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect></FormField>
                <FormField name="label" label="Ad"><Input maxLength={80} placeholder="Məs. Kassa" /></FormField>
                <FormField name="instructions" label="Valideyn üçün təlimat" optional className="sm:col-span-2"><Input maxLength={500} placeholder="Məs. bank rekvizitləri" /></FormField>
                <div><SubmitButton>Üsul əlavə et</SubmitButton></div>
              </ActionForm>
            )}
          </Panel>
        </div>
      )}

      {pages > 1 && tab !== "ayarlar" && (
        <nav className="flex items-center justify-between text-sm" aria-label="Səhifələr">
          {page > 1 ? <Link className="font-medium text-forest-700 hover:underline" href={qs(page - 1)}>Əvvəlki</Link> : <span />}
          <span className="text-charcoal-500">{page} / {pages}</span>
          {page < pages ? <Link className="font-medium text-forest-700 hover:underline" href={qs(page + 1)}>Növbəti</Link> : <span />}
        </nav>
      )}
    </div>
  );
}

const STATUS_AZ: Record<string, string> = {
  draft: "Qaralama", open: "Açıq", partially_paid: "Qismən ödənilib", overdue: "Gecikmiş", paid: "Ödənilib", void: "Ləğv edilib",
  pending_confirmation: "Təsdiq gözləyir", confirmed: "Təsdiqlənib", rejected: "Rədd edilib", voided: "Ləğv edilib",
};
