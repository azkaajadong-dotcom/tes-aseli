import { LineageView } from "@/components/modules/lineage/lineage-view";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("app.lineage");
}

export default function Page() {
  return <LineageView />;
}
