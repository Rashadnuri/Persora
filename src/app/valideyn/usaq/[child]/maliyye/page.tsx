import { Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/format";
import { ActionForm, NativeSelect, SubmitButton } from "@/components/app/action-form";
import { FormField, RequestKey } from "@/components/app/form-field";
import { Empty, Money, Panel, Stat, Status, Table, Td, bakuToday, fmtDate } from "@/components/app/kit";
import { tr } from "@/server/queries/marketplace";
import { reportPaymentAction } from "@/server/actions/portal";
import { db, requireViewer } from "@/server/auth/viewer";
import { childFinance, myChild } from "@/server/queries/portal";

export const metadata = { title: "Maliyyə" };
const METHOD: Record<string, string> = { cash: "Nağd", bank_transfer: "Bank köçürməsi", card_external: "Kart (bağçanın terminalı)", other: "Digər" };

export default async function FinancePage({ params }: { params: Promise<{ child: string }> }) {
  const { child } = await params;
  const actor = await requireViewer(`/valideyn/usaq/${child}/maliyye`);
  const data = await db(async (tx) => {
    const c = await myChild(tx, actor.userId, child);
    return c?.canViewFinance ? { c, f: await childFinance(tx, child) } : { c, f: null };
  });
  if (!data.f) return <Empty>Bu uşağın maliyyə məlumatlarına baxmaq üçün bağça sizə icazə verməyib.</Empty>;
  const { invoices, payments, balance, methods } = data.f;
  const open = invoices.filter((i) => i.status === "issued" && i.balanceMinor > 0);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Qalıq borc" value={<Money minor={balance?.outstandingMinor ?? 0} />} tone={(balance?.outstandingMinor ?? 0) > 0 ? "warning" : "success"} />
        <Stat label="Gecikmiş" value={<Money minor={balance?.overdueMinor ?? 0} />} tone={(balance?.overdueMinor ?? 0) > 0 ? "danger" : "default"} />
        <Stat label="Təsdiq gözləyən" value={<Money minor={balance?.pendingConfirmationMinor ?? 0} />} hint="Bağça təsdiqləyənə qədər ödənilmiş sayılmır" />
        <Stat label="Kredit (artıq ödəniş)" value={<Money minor={balance?.creditMinor ?? 0} />} />
      </div>
      <Panel title="Hesab-fakturalar">
        <Table head={["Nömrə", "Dövr", "Son tarix", "Məbləğ", "Ödənilib", "Qalıq", "Status"]} empty="Hesab-faktura yoxdur.">
          {invoices.map((i) => (
            <tr key={i.id}>
              <Td className="font-medium whitespace-nowrap">{i.number ?? "—"}</Td>
              <Td className="whitespace-nowrap">{i.periodStart ? `${fmtDate(i.periodStart)} – ${fmtDate(i.periodEnd)}` : "—"}</Td>
              <Td className="whitespace-nowrap">{fmtDate(i.dueDate)}</Td>
              <Td><Money minor={i.totalMinor} /></Td>
              <Td><Money minor={i.paidMinor} /></Td>
              <Td className="font-semibold"><Money minor={i.balanceMinor} /></Td>
              <Td><Status value={i.status === "void" ? "void" : i.displayStatus ?? i.status} /></Td>
            </tr>
          ))}
        </Table>
      </Panel>
      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <Panel title="Ödənişlər" description="Bağçanın qeydə aldığı və ya sizin bildirdiyiniz ödənişlər.">
          <Table head={["Tarix", "Məbləğ", "Üsul", "Qəbz", "Status"]} empty="Ödəniş yoxdur.">
            {payments.map((p) => (
              <tr key={p.id}>
                <Td className="whitespace-nowrap">{fmtDate(p.paidOn)}</Td>
                <Td><Money minor={p.amountMinor} /></Td>
                <Td>{p.methodKind ? METHOD[p.methodKind] ?? p.methodKind : "—"}</Td>
                <Td className="tabular">{p.receiptNumber ?? "—"}</Td>
                <Td><Status value={p.status} />{p.rejectedReason && <span className="block text-[12px] text-danger-700">{p.rejectedReason}</span>}</Td>
              </tr>
            ))}
          </Table>
        </Panel>
        <Panel title="Ödənişi bildir" description="Bağçaya etdiyiniz ödənişi bildirin. Platforma pul qəbul etmir; ödəniş bağça təsdiqlədikdən sonra nəzərə alınır.">
          {methods.length === 0 ? <Empty>Bağça hələ ödəniş üsulu əlavə etməyib.</Empty> : (
            <ActionForm action={reportPaymentAction} className="space-y-3">
              <input type="hidden" name="childId" value={child} /><RequestKey />
              <FormField name="methodId" label="Ödəniş üsulu">
                <NativeSelect defaultValue="">
                  <option value="" disabled>Seçin</option>
                  {methods.map((m) => <option key={m.id} value={m.id}>{tr(m.label as Record<string, string>, METHOD[m.kind] ?? m.kind)}</option>)}
                </NativeSelect>
              </FormField>
              <FormField name="invoiceId" label="Hesab-faktura" optional>
                <NativeSelect defaultValue="">
                  <option value="">Ümumi ödəniş</option>
                  {open.map((i) => <option key={i.id} value={i.id}>{i.number} · qalıq {formatMoney(i.balanceMinor, { decimals: true })}</option>)}
                </NativeSelect>
              </FormField>
              <div className="grid grid-cols-2 gap-3">
                <FormField name="amount" label="Məbləğ (₼)"><Input inputMode="decimal" placeholder="150,00" /></FormField>
                <FormField name="paidOn" label="Ödəniş tarixi"><Input type="date" max={bakuToday()} defaultValue={bakuToday()} /></FormField>
              </div>
              <FormField name="reference" label="Qəbz / köçürmə nömrəsi" optional><Input maxLength={120} /></FormField>
              <SubmitButton pendingLabel="Göndərilir…">Bildir</SubmitButton>
            </ActionForm>
          )}
        </Panel>
      </div>
    </div>
  );
}
