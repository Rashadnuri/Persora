import { SiteFooter } from "@/components/marketplace/site-footer";
import { SiteHeader } from "@/components/marketplace/site-header";
import { getViewerContext, homeFor } from "@/server/auth/viewer";

export default async function MarketplaceLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getViewerContext().catch(() => null);
  const account = ctx ? { href: homeFor(ctx), label: "Kabinetim" } : null;
  return (
    <div data-surface="marketplace" className="flex min-h-dvh flex-col bg-background">
      <a href="#main" className="sr-only z-50 rounded-md bg-navy-800 px-4 py-2 text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        Əsas məzmuna keç
      </a>
      <SiteHeader account={account} />
      <main id="main" className="flex-1">{children}</main>
      <SiteFooter />
    </div>
  );
}
