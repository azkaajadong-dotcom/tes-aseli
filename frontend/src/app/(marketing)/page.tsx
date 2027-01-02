import { LandingPage } from "@/components/marketing/landing-page";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  // Root layout supplies the site defaults; the landing page declares its own
  // canonical URL and Open Graph/Twitter card for the home route.
  return localizedMetadata("home", "home", "/");
}

export default function Page() {
  return <LandingPage />;
}
