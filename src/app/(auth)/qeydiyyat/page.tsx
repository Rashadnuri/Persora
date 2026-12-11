import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/auth-form";
import { getViewer } from "@/server/auth/viewer";
import { safeNext } from "@/server/auth/redirect";

export const metadata: Metadata = { title: "Qeydiyyat", robots: { index: false } };

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next, "/kabinet");
  if (await getViewer()) redirect(next);
  return (
    <>
      <h1 className="font-display text-2xl font-semibold text-navy-800">Hesab yaradın</h1>
      <p className="mt-1 text-sm text-charcoal-500">
        Valideyn hesabı ilə müraciətlərinizi və uşağınızın məlumatlarını izləyirsiniz. Bağça hesabı üçün qeydiyyatdan sonra bağçanızı əlavə edin.
        Bağçaya əməkdaş və ya valideyn kimi bağlanmaq yalnız bağçanın dəvəti ilə mümkündür.
      </p>
      <div className="mt-6"><AuthForm mode="sign-up" next={next} /></div>
      <p className="mt-6 text-center text-sm text-charcoal-600">Artıq hesabınız var? <Link href={`/giris?next=${encodeURIComponent(next)}`} className="font-semibold text-forest-700 hover:underline">Daxil ol</Link></p>
    </>
  );
}
