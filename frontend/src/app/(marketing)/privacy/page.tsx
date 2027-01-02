import { PrivacyPage } from "@/components/marketing/legal-pages";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("privacy", "privacy", "/privacy");
}

export default PrivacyPage;
