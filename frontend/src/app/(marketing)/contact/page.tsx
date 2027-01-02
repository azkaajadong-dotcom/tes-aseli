import { ContactPage } from "@/components/marketing/info-pages";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("contact", "contact", "/contact");
}

export default ContactPage;
