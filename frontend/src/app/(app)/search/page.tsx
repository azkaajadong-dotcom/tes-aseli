import { SearchView } from "@/components/modules/account/search-view";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("app.search");
}

export default function Page() {
  return <SearchView />;
}
