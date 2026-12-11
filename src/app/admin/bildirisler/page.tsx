import { NotificationsView } from "@/components/app/notifications-view";
import { requirePlatformAdmin } from "@/server/auth/viewer";

export const metadata = { title: "Bildirişlər" };

export default async function AdminNotifications() {
  await requirePlatformAdmin();
  return <NotificationsView path="/admin/bildirisler" />;
}
