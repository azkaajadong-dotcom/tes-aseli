import { ProjectsGrid } from "@/components/modules/dashboard/projects-grid";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("app.projects");
}

export default function Page() {
  return <ProjectsGrid />;
}
