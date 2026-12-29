import { StudioView } from "@/components/modules/studio/studio-view";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("app.studio");
}

export default function Page() {
  return <StudioView />;
}
