import type { Metadata } from "next";
import { requireViewer } from "@/server/auth/viewer";
import { AuthForm } from "@/components/auth/auth-form";

export const metadata: Metadata = { title: "Yeni şifrə", robots: { index: false } };

/** Reached from the recovery e-mail: /auth/confirm establishes the session, then redirects here. */
export default async function UpdatePasswordPage() {
  await requireViewer("/sifre/yeni");
  return (
    <>
      <h1 className="font-display text-2xl font-semibold text-navy-800">Yeni şifrə</h1>
      <p className="mt-1 text-sm text-charcoal-500">Ən azı 8 simvol.</p>
      <div className="mt-6"><AuthForm mode="update" next="/kabinet" /></div>
    </>
  );
}
