import { SettingsView } from "@/components/modules/account/settings-view";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("app.settings");
}

export default function Page() {
  return <SettingsView />;
}
