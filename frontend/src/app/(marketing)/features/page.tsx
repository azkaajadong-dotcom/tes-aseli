import FeaturesPage from "@/components/marketing/features-page";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("features", "features", "/features");
}

export default FeaturesPage;
