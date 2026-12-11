import { redirect } from "next/navigation";
import { getViewerContext, homeFor } from "@/server/auth/viewer";

/** Sends a signed-in user to their workspace (organization, family portal or admin console). */
export default async function AccountRedirect() {
  const ctx = await getViewerContext();
  if (!ctx) redirect("/giris?next=/kabinet");
  redirect(homeFor(ctx));
}
