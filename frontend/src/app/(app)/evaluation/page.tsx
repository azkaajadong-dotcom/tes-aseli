import { ModuleLauncher } from "@/components/layout/module-launcher";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("app.evaluation");
}

export default function Page() {
  return (
    <ModuleLauncher
      segment="evaluation"
      icon="evaluation"
    />
  );
}
