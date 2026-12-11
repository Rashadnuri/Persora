import type { Metadata } from "next";
import { DesignSystemShowcase } from "@/components/design-system/showcase";

export const metadata: Metadata = { title: "Dizayn sistemi", description: "Dizayn tokenləri və komponent nümunələri (nümunə məlumatlarla).", robots: { index: false } };

export default function Page() {
  return <DesignSystemShowcase />;
}
