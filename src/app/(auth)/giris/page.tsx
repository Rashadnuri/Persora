import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/auth-form";
import { getViewer } from "@/server/auth/viewer";
import { safeNext } from "@/server/auth/redirect";

export const metadata: Metadata = { title: "Daxil ol", robots: { index: false } };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string; xeta?: string }> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next, "/kabinet");
  if (await getViewer()) redirect(next);
  return (
    <>
      <h1 className="font-display text-2xl font-semibold text-navy-800">Daxil ol</h1>
      <p className="mt-1 text-sm text-charcoal-500">Valideyn, bağça əməkdaşı və ya platforma hesabınızla.</p>
      {sp.xeta === "link" && <p role="alert" className="mt-4 rounded-md bg-danger-50 px-3 py-2 text-[13px] font-medium text-danger-700">Keçid etibarsızdır və ya vaxtı bitib. Yenidən cəhd edin.</p>}
      <div className="mt-6"><AuthForm mode="sign-in" next={next} /></div>
      <p className="mt-6 text-center text-sm text-charcoal-600">Hesabınız yoxdur? <Link href={`/qeydiyyat?next=${encodeURIComponent(next)}`} className="font-semibold text-forest-700 hover:underline">Qeydiyyat</Link></p>
    </>
  );
}
