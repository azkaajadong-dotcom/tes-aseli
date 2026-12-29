import { TestingView } from "@/components/modules/testing/testing-view";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("app.testing");
}

export default function Page() {
  return <TestingView />;
}
