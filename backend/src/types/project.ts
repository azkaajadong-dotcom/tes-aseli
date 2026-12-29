import type { ProjectRole } from "@/lib/auth/roles";
import type { ProjectStatus } from "@/schemas/project.schema";

/** Domain types for projects. Mirrors public.projects without a parallel model. */

export interface Project {
  id: string;
  ownerId: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectWithRole extends Project {
  /** The authenticated caller's role in this project. */
  role: ProjectRole;
}

export interface ProjectListResult {
  projects: ProjectWithRole[];
  total: number;
}
