import { CreateProjectView } from "@/components/modules/dashboard/create-project-view";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("app.newProject");
}

export default function Page() {
  return <CreateProjectView />;
}
