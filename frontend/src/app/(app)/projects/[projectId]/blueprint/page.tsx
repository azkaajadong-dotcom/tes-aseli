import { BlueprintView } from "@/components/modules/blueprint/blueprint-view";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("app.blueprint");
}

export default function Page() {
  return <BlueprintView />;
}
