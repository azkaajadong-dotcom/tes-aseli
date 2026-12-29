import { TeamView } from "@/components/modules/team/team-view";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("app.team");
}

export default function Page() {
  return <TeamView />;
}
