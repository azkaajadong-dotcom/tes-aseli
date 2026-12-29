import { OverviewView } from "@/components/modules/overview/overview-view";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("app.projectOverview");
}

export default function Page() {
  return <OverviewView />;
}
