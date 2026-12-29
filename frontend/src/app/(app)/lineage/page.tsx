import { ModuleLauncher } from "@/components/layout/module-launcher";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("app.lineage");
}

export default function Page() {
  return (
    <ModuleLauncher
      segment="lineage"
      icon="lineage"
    />
  );
}
