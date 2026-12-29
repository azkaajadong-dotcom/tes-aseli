import { DashboardView } from "@/components/modules/dashboard/dashboard-view";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("app.dashboard");
}

export default function Page() {
  return <DashboardView />;
}
