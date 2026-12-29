import type { CommentTargetType } from "@/schemas/collaboration.schema";
import type { ProjectRole } from "@/lib/auth/roles";

/** Domain types for Phase 8 — collaboration (comments, activity, contributors). */

export interface Comment {
  id: string;
  projectId: string;
  targetType: CommentTargetType;
  targetId: string;
  parentCommentId: string | null;
  authorId: string;
  author: { displayName: string; avatarUrl: string | null } | null;
  body: string;
  createdAt: string;
  updatedAt: string;
}

export interface CommentListResult {
  comments: Comment[];
  total: number;
}

export interface ActivityEntry {
  id: string;
  projectId: string;
  actorId: string | null;
  actor: { displayName: string; avatarUrl: string | null } | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface ActivityListResult {
  entries: ActivityEntry[];
  total: number;
}

export interface ContributorSummary {
  userId: string;
  displayName: string | null;
  role: ProjectRole;
  activityCount: number;
  commentCount: number;
  decisionCount: number;
  lastActiveAt: string | null;
}

export interface ActivitySummary {
  projectId: string;
  since: string;
  total: number;
  latestActivityAt: string | null;
  byAction: Array<{ action: string; count: number }>;
  byActor: Array<{ actorId: string; displayName: string | null; count: number }>;
}
