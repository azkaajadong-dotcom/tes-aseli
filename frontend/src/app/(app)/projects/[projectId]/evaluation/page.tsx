import { EvaluationView } from "@/components/modules/evaluation/evaluation-view";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("app.evaluation");
}

export default function Page() {
  return <EvaluationView />;
}
