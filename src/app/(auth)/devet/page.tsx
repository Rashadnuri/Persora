import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/app/action-form";
import { acceptInvitationAction } from "@/server/actions/onboarding";
import { getViewerContext } from "@/server/auth/viewer";

export const metadata: Metadata = { title: "Dəvəti qəbul et", robots: { index: false }, referrer: "no-referrer" };

export default async function InvitationPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const valid = /^[0-9a-f]{64}$/.test(token ?? "");
  const ctx = await getViewerContext();
  if (valid && !ctx) redirect(`/giris?next=${encodeURIComponent(`/devet?token=${token}`)}`);
  return (
    <>
      <h1 className="font-display text-2xl font-semibold text-navy-800">Dəvəti qəbul et</h1>
      {!valid ? (
        <p role="alert" className="mt-3 text-sm text-danger-700">Dəvət linki yanlışdır. Linki sizə göndərən şəxsdən yenisini istəyin.</p>
      ) : (
        <>
          <p className="mt-2 text-sm text-charcoal-600">
            Siz <span className="font-medium">{ctx?.user.email}</span> hesabı ilə daxil olmusunuz. Dəvət başqa e-poçt ünvanına göndərilibsə, qəbul edilməyəcək.
          </p>
          <ActionForm action={acceptInvitationAction} className="mt-6">
            <input type="hidden" name="token" value={token} />
            <SubmitButton className="w-full">Qəbul et</SubmitButton>
          </ActionForm>
        </>
      )}
    </>
  );
}
