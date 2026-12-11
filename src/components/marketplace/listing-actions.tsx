"use client";
import * as React from "react";
import Link from "next/link";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ActionForm, NativeSelect, SubmitButton, useFieldError } from "@/components/app/action-form";
import { FormField } from "@/components/app/form-field";
import { submitInquiryAction, submitReviewAction } from "@/server/actions/marketplace";
import { cn } from "@/lib/utils";

type Kind = "inquiry" | "visit" | "application";
const TABS: { kind: Kind; label: string; hint: string }[] = [
  { kind: "inquiry", label: "Sual", hint: "Sualınız birbaşa bağçaya göndərilir." },
  { kind: "visit", label: "Ziyarət", hint: "Uyğun vaxtı seçin; bağça təsdiqləyəcək." },
  { kind: "application", label: "Qeydiyyat", hint: "Uşağınız üçün qeydiyyat müraciəti. Hesabınıza daxil olmalısınız." },
];

/** Inquiry / visit request / enrollment application for one public listing. */
export function ListingInquiry({ listingId, slug, signedIn, defaultName, defaultEmail, minDate }: {
  listingId: string; slug: string; signedIn: boolean; defaultName?: string | null; defaultEmail?: string | null;
  /** Earliest selectable date (YYYY-MM-DD), computed on the server so render stays pure. */
  minDate: string;
}) {
  const [kind, setKind] = React.useState<Kind>("inquiry");
  const tab = TABS.find((t) => t.kind === kind)!;
  return (
    <div className="rounded-lg border bg-card p-5 shadow-xs">
      <h2 className="font-display text-[17px] font-semibold text-navy-800">Bağça ilə əlaqə</h2>
      <div role="tablist" aria-label="Müraciət növü" className="mt-4 grid grid-cols-3 gap-1 rounded-md bg-ivory-100 p-1">
        {TABS.map((t) => (
          <button
            key={t.kind} type="button" role="tab" aria-selected={kind === t.kind} onClick={() => setKind(t.kind)}
            className={cn("cursor-pointer rounded-sm px-2 py-1.5 text-[13px] font-medium", kind === t.kind ? "bg-card text-navy-800 shadow-xs" : "text-charcoal-600 hover:text-navy-800")}
          >{t.label}</button>
        ))}
      </div>
      <p className="mt-3 text-[13px] text-charcoal-500">{tab.hint}</p>
      {kind === "application" && !signedIn ? (
        <div className="mt-4 space-y-3 rounded-md bg-ivory-100 p-4 text-sm text-charcoal-700">
          <p>Qeydiyyat müraciəti uşağınızın məlumatlarını bağçaya ötürür, ona görə hesab tələb olunur. Qərarı kabinetinizdə izləyəcəksiniz.</p>
          <div className="flex flex-wrap gap-2">
            <Link href={`/giris?next=/bagcalar/${slug}`} className="font-semibold text-forest-700 hover:underline">Daxil ol</Link>
            <span aria-hidden>·</span>
            <Link href={`/qeydiyyat?next=/bagcalar/${slug}`} className="font-semibold text-forest-700 hover:underline">Hesab yarat</Link>
          </div>
        </div>
      ) : (
        <ActionForm key={kind} action={submitInquiryAction} className="mt-4 space-y-3">
          <input type="hidden" name="listingId" value={listingId} />
          <input type="hidden" name="kind" value={kind} />
          <FormField name="contactName" label="Adınız"><Input autoComplete="name" defaultValue={defaultName ?? ""} required /></FormField>
          <FormField name="contactPhone" label="Telefon"><Input type="tel" autoComplete="tel" placeholder="+994 50 000 00 00" required /></FormField>
          <FormField name="contactEmail" label="E-poçt" optional><Input type="email" autoComplete="email" defaultValue={defaultEmail ?? ""} /></FormField>
          {kind === "visit" && (
            <div className="grid grid-cols-2 gap-3">
              <FormField name="visitDate" label="Tarix"><Input type="date" min={minDate} required /></FormField>
              <FormField name="visitTime" label="Vaxt">
                <NativeSelect defaultValue="10:00">{["09:00", "10:00", "11:00", "12:00", "14:00", "15:00", "16:00", "17:00"].map((t) => <option key={t}>{t}</option>)}</NativeSelect>
              </FormField>
            </div>
          )}
          {kind === "application" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <FormField name="childFirstName" label="Uşağın adı"><Input required /></FormField>
                <FormField name="childLastName" label="Soyadı"><Input required /></FormField>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <FormField name="childBirthDate" label="Doğum tarixi"><Input type="date" max={new Date().toISOString().slice(0, 10)} required /></FormField>
                <FormField name="desiredStart" label="Başlama tarixi" optional><Input type="date" min={minDate} /></FormField>
              </div>
            </>
          )}
          <FormField name="message" label="Mesaj" optional><Textarea rows={3} maxLength={2000} /></FormField>
          <label className="flex items-start gap-2.5 text-[13px] text-charcoal-600">
            <input type="checkbox" name="consent" className="mt-0.5 size-4 accent-forest-700" required />
            Əlaqə məlumatlarımın bu bağça ilə paylaşılmasına razıyam.
          </label>
          <ConsentError />
          <SubmitButton className="w-full" pendingLabel="Göndərilir…">Göndər</SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}

function ConsentError() {
  const error = useFieldError("consent");
  return error ? <p role="alert" className="text-xs font-medium text-danger-600">{error}</p> : null;
}

export function ReviewForm({ listingId, slug }: { listingId: string; slug: string }) {
  return (
    <ActionForm action={submitReviewAction} className="space-y-3 rounded-lg border bg-card p-5">
      <h3 className="font-display text-[15px] font-semibold text-navy-800">Rəy yazın</h3>
      <p className="text-[13px] text-charcoal-500">Rəyi yalnız bu bağçada uşağı qeydiyyatda olan ailələr yaza bilər. Rəy moderasiyadan sonra dərc olunur.</p>
      <input type="hidden" name="listingId" value={listingId} />
      <input type="hidden" name="slug" value={slug} />
      <FormField name="rating" label="Qiymət">
        <NativeSelect defaultValue="">
          <option value="" disabled>Seçin</option>
          {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} / 5</option>)}
        </NativeSelect>
      </FormField>
      <FormField name="body" label="Rəyiniz"><Textarea rows={4} minLength={20} maxLength={3000} /></FormField>
      <SubmitButton pendingLabel="Göndərilir…">Rəyi göndər</SubmitButton>
    </ActionForm>
  );
}
