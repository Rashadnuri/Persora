import { NotificationsView } from "@/components/app/notifications-view";
import { orgAccess } from "@/server/auth/org-access";

export const metadata = { title: "Bildirişlər" };

export default async function OrgNotifications({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  await orgAccess(org);
  return <NotificationsView path={`/app/${org}/bildirisler`} />;
}
