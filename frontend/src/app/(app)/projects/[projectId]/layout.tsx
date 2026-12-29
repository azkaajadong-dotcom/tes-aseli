import { Suspense } from "react";
import { ProjectWorkspace, WorkspaceSkeleton } from "@/components/layout/project-workspace";

/** Project ids are created in the browser, so params are read client-side inside Suspense. */
export default function ProjectLayout({ children }: LayoutProps<"/projects/[projectId]">) {
  return (
    <Suspense fallback={<WorkspaceSkeleton />}>
      <ProjectWorkspace>{children}</ProjectWorkspace>
    </Suspense>
  );
}
