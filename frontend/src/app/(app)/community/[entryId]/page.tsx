import { ShowcaseDetailView } from "@/components/modules/community/showcase-detail-view";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("app.showcase");
}

export default function Page() {
  return <ShowcaseDetailView />;
}
