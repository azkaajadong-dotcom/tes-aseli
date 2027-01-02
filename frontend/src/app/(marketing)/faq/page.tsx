import { FaqPage } from "@/components/marketing/info-pages";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("faq", "faq", "/faq");
}

export default FaqPage;
