import { IdeaView } from "@/components/modules/idea/idea-view";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("app.idea");
}

export default function Page() {
  return <IdeaView />;
}
