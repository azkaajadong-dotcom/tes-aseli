import { AboutPage } from "@/components/marketing/info-pages";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("about", "about", "/about");
}

export default AboutPage;
