import { ReferencesView } from "@/components/modules/references/references-view";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("app.references");
}

export default function Page() {
  return <ReferencesView />;
}
