import { ProfileView } from "@/components/modules/account/profile-view";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("app.profile");
}

export default function Page() {
  return <ProfileView />;
}
