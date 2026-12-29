import { CommunityView } from "@/components/modules/community/community-view";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("app.community");
}

export default function Page() {
  return <CommunityView />;
}
