import type { ProjectRole } from "@/lib/auth/roles";

/** Domain types for project membership. */

export interface MemberProfileSummary {
  displayName: string;
  avatarUrl: string | null;
}

export interface ProjectMemberView {
  id: string;
  projectId: string;
  userId: string;
  role: ProjectRole;
  invitedBy: string | null;
  createdAt: string;
  updatedAt: string;
  profile: MemberProfileSummary | null;
}
