import { NotificationsView } from "@/components/modules/account/notifications-view";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("app.notifications");
}

export default function Page() {
  return <NotificationsView />;
}
