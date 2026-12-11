import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth/auth-form";

export const metadata: Metadata = { title: "Şifrə bərpası", robots: { index: false } };

export default function ResetPage() {
  return (
    <>
      <h1 className="font-display text-2xl font-semibold text-navy-800">Şifrə bərpası</h1>
      <p className="mt-1 text-sm text-charcoal-500">E-poçt ünvanınızı yazın; bərpa keçidi göndərəcəyik.</p>
      <div className="mt-6"><AuthForm mode="reset" /></div>
      <p className="mt-6 text-center text-sm"><Link href="/giris" className="font-semibold text-forest-700 hover:underline">Girişə qayıt</Link></p>
    </>
  );
}
