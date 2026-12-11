import type { Metadata } from "next";
import Link from "next/link";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ActionForm, NativeSelect, SubmitButton } from "@/components/app/action-form";
import { FormField } from "@/components/app/form-field";
import { createOrganizationAction } from "@/server/actions/onboarding";
import { getViewer, publicDb } from "@/server/auth/viewer";
import { getReference } from "@/server/queries/marketplace";

export const metadata: Metadata = { title: "Bağçanı qoşun", robots: { index: false } };

export default async function JoinPage() {
  const viewer = await getViewer();
  if (!viewer) {
    return (
      <>
        <h1 className="font-display text-2xl font-semibold text-navy-800">Bağçanızı Presora-ya qoşun</h1>
        <p className="mt-2 text-sm text-charcoal-600">Əvvəlcə şəxsi hesab yaradın və ya daxil olun. Sonra bağçanızı qeydiyyatdan keçirəcəksiniz. Platforma komandası təşkilatı təsdiqləyənə qədər profil ictimai axtarışda görünmür.</p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          <Button asChild><Link href="/qeydiyyat?next=/qosul">Hesab yarat</Link></Button>
          <Button asChild variant="outline"><Link href="/giris?next=/qosul">Daxil ol</Link></Button>
        </div>
      </>
    );
  }
  const ref = await publicDb((tx) => getReference(tx));
  return (
    <>
      <h1 className="font-display text-2xl font-semibold text-navy-800">Bağçanı qeydiyyatdan keçirin</h1>
      <p className="mt-1 text-sm text-charcoal-500">Siz təşkilatın sahibi olacaqsınız. Növbəti addımda yoxlama üçün hüquqi məlumatları göndərəcəksiniz.</p>
      <ActionForm action={createOrganizationAction} className="mt-6 space-y-4">
        <FormField name="displayName" label="Bağçanın adı"><Input maxLength={120} /></FormField>
        <FormField name="slug" label="Qısa ad (URL)" hint="Məs. gunes-bagcasi"><Input maxLength={50} /></FormField>
        <FormField name="branchName" label="İlk filialın adı"><Input maxLength={120} placeholder="Məs. Yasamal filialı" /></FormField>
        <div className="grid grid-cols-2 gap-3">
          <FormField name="cityId" label="Şəhər" optional><NativeSelect defaultValue=""><option value="">—</option>{ref.cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</NativeSelect></FormField>
          <FormField name="districtId" label="Rayon" optional>
            <NativeSelect defaultValue=""><option value="">—</option>{ref.cities.map((c) => <optgroup key={c.id} label={c.name}>{ref.districts.filter((d) => d.cityId === c.id).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</optgroup>)}</NativeSelect>
          </FormField>
        </div>
        <SubmitButton className="w-full" pendingLabel="Yaradılır…">Təşkilatı yarat</SubmitButton>
      </ActionForm>
    </>
  );
}
