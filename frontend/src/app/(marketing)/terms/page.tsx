import { TermsPage } from "@/components/marketing/legal-pages";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("terms", "terms", "/terms");
}

export default TermsPage;
