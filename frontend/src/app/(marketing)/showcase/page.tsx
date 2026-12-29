import { ShowcasePage } from "@/components/marketing/showcase-page";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("showcase", "showcase");
}

export default function Page() {
  return <ShowcasePage />;
}
