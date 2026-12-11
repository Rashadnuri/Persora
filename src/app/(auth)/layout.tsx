import Link from "next/link";
import { Logo } from "@/components/brand/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-ivory-100">
      <header className="container-page flex h-16 items-center"><Logo /></header>
      <main id="main" className="flex flex-1 items-start justify-center px-4 pt-6 pb-16 sm:pt-12">
        <div className="w-full max-w-md rounded-xl border bg-card p-6 shadow-sm sm:p-8">{children}</div>
      </main>
      <footer className="pb-6 text-center text-[12px] text-charcoal-500">
        <Link href="/" className="hover:underline">Ana səhifə</Link> · <Link href="/elaqe" className="hover:underline">Əlaqə</Link>
      </footer>
    </div>
  );
}
