import type { Metadata, Viewport } from "next";
import { Inter, Manrope } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

const inter = Inter({ subsets: ["latin", "latin-ext", "cyrillic"], variable: "--font-inter", display: "swap" });
const manrope = Manrope({ subsets: ["latin", "latin-ext", "cyrillic"], variable: "--font-manrope", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Presora — Early Education. Better Managed.", template: "%s · Presora" },
  description:
    "Presora: Azərbaycanda özəl bağçaları müqayisə edin, bağça idarəetməsini bir platformada aparın və uşağınızın gününü izləyin.",
  applicationName: "Presora",
  openGraph: { siteName: "Presora", type: "website", locale: "az_AZ" },
};

export const viewport: Viewport = {
  themeColor: "#172C35",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="az" className={`${inter.variable} ${manrope.variable}`}>
      <body>
        <TooltipProvider delayDuration={250}>{children}</TooltipProvider>
        <Toaster />
      </body>
    </html>
  );
}
