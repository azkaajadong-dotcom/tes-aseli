import { CompareView } from "@/components/modules/studio/compare-view";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("app.compare");
}

export default function Page() {
  return <CompareView />;
}
