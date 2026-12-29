import "server-only";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { Tables } from "@/types/database";
import type { ProjectRole } from "@/lib/auth/roles";
import { databaseError } from "@/lib/errors/database";
import { executePagedQuery } from "@/lib/api/paged-query";

import type {
  ActivityEntry,
  ActivityListResult,
  ActivitySummary,
  Comment,
  CommentListResult,
  ContributorSummary,
} from "@/types/collaboration";
import type {
  CommentTargetType,
  ListActivityQuery,
  ListProjectCommentsQuery,
} from "@/schemas/collaboration.schema";

/**
 * Repository for Phase 8 — collaboration.
 *
 * Comments are read/written through the caller's RLS-scoped client (members
 * read, members comment as themselves, authors or managers edit/delete).
 * Activity rows are written ONLY by database triggers; this repository reads
 * them RLS-scoped and calls the member-only summary RPCs.
 */

const COMMENT_COLUMNS =
  "id, project_id, target_type, target_id, parent_comment_id, author_id, body, created_at, updated_at" as const;

const ACTIVITY_COLUMNS =
  "id, project_id, actor_id, action, entity_type, entity_id, metadata, created_at" as const;

type CommentRow = Tables<"comments"> & {
  profiles: { display_name: string; avatar_url: string | null } | null;
};

type ActivityRow = Tables<"activity_logs"> & {
  profiles: { display_name: string; avatar_url: string | null } | null;
};

function mapComment(row: CommentRow): Comment {
  return {
    id: row.id,
    projectId: row.project_id,
    targetType: row.target_type as CommentTargetType,
    targetId: row.target_id,
    parentCommentId: row.parent_comment_id,
    authorId: row.author_id,
    author: row.profiles
      ? { displayName: row.profiles.display_name, avatarUrl: row.profiles.avatar_url }
      : null,
    body: row.body,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapActivity(row: ActivityRow): ActivityEntry {
  return {
    id: row.id,
    projectId: row.project_id,
    actorId: row.actor_id,
    actor: row.profiles
      ? { displayName: row.profiles.display_name, avatarUrl: row.profiles.avatar_url }
      : null,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    metadata: (row.metadata ?? {}) as Record<string, unknown>,
    createdAt: row.created_at,
  };
}

export async function insertComment(
  supabase: AppSupabaseClient,
  input: {
    project_id: string;
    target_type: CommentTargetType;
    target_id: string;
    parent_comment_id: string | null;
    author_id: string;
    body: string;
  },
): Promise<Comment> {
  const { data, error } = await supabase
    .from("comments")
    .insert(input)
    .select(`${COMMENT_COLUMNS}, profiles!comments_author_id_fkey(display_name, avatar_url)`)
    .single();
  if (error) throw databaseError("comments.insert", error);
  return mapComment(data as CommentRow);
}

export async function findCommentById(
  supabase: AppSupabaseClient,
  commentId: string,
): Promise<Comment | null> {
  const { data, error } = await supabase
    .from("comments")
    .select(`${COMMENT_COLUMNS}, profiles!comments_author_id_fkey(display_name, avatar_url)`)
    .eq("id", commentId)
    .maybeSingle();
  if (error) throw databaseError("comments.find", error);
  return data ? mapComment(data as CommentRow) : null;
}

export async function listCommentsForProject(
  supabase: AppSupabaseClient,
  projectId: string,
  query: ListProjectCommentsQuery,
): Promise<CommentListResult> {
  let request = supabase
    .from("comments")
    .select(
      `${COMMENT_COLUMNS}, profiles!comments_author_id_fkey(display_name, avatar_url)`,
      { count: "exact" },
    )
    .eq("project_id", projectId);
  if (query.targetType) request = request.eq("target_type", query.targetType);
  if (query.targetId) request = request.eq("target_id", query.targetId);

  const { rows, total } = await executePagedQuery<CommentRow>(
    request.order("created_at", { ascending: query.order === "asc" }),
    query.page,
    query.pageSize,
    "comments.list",
  );
  return { comments: rows.map(mapComment), total };
}

export async function updateCommentBody(
  supabase: AppSupabaseClient,
  commentId: string,
  body: string,
): Promise<Comment | null> {
  const { data, error } = await supabase
    .from("comments")
    .update({ body })
    .eq("id", commentId)
    .select(`${COMMENT_COLUMNS}, profiles!comments_author_id_fkey(display_name, avatar_url)`)
    .maybeSingle();
  if (error) throw databaseError("comments.update", error);
  return data ? mapComment(data as CommentRow) : null;
}

export async function deleteCommentById(
  supabase: AppSupabaseClient,
  commentId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("comments")
    .delete()
    .eq("id", commentId)
    .select("id");
  if (error) throw databaseError("comments.delete", error);
  return (data ?? []).length > 0;
}

export async function listActivityForProject(
  supabase: AppSupabaseClient,
  projectId: string,
  query: ListActivityQuery,
): Promise<ActivityListResult> {
  let request = supabase
    .from("activity_logs")
    .select(
      `${ACTIVITY_COLUMNS}, profiles!activity_logs_actor_id_fkey(display_name, avatar_url)`,
      { count: "exact" },
    )
    .eq("project_id", projectId);
  if (query.action) request = request.eq("action", query.action);
  if (query.actorId) request = request.eq("actor_id", query.actorId);
  if (query.entityType) request = request.eq("entity_type", query.entityType);
  if (query.entityId) request = request.eq("entity_id", query.entityId);
  if (query.since) request = request.gte("created_at", query.since);

  const { rows, total } = await executePagedQuery<ActivityRow>(
    request.order("created_at", { ascending: query.order === "asc" }),
    query.page,
    query.pageSize,
    "activity_logs.list",
  );
  return { entries: rows.map(mapActivity), total };
}

export async function listProjectContributors(
  supabase: AppSupabaseClient,
  projectId: string,
): Promise<ContributorSummary[]> {
  const { data, error } = await supabase.rpc("project_contributors", {
    p_project_id: projectId,
  });
  if (error) throw databaseError("project_contributors", error);
  return ((data ?? []) as Array<{
    user_id: string;
    display_name: string | null;
    role: ProjectRole;
    activity_count: number | string;
    comment_count: number | string;
    decision_count: number | string;
    last_active_at: string | null;
  }>).map((row) => ({
    userId: row.user_id,
    displayName: row.display_name,
    role: row.role,
    activityCount: Number(row.activity_count),
    commentCount: Number(row.comment_count),
    decisionCount: Number(row.decision_count),
    lastActiveAt: row.last_active_at,
  }));
}

export async function getProjectActivitySummary(
  supabase: AppSupabaseClient,
  projectId: string,
  since: string,
): Promise<ActivitySummary> {
  const { data, error } = await supabase.rpc("project_activity_summary", {
    p_project_id: projectId,
    p_since: since,
  });
  if (error) throw databaseError("project_activity_summary", error);
  const raw = (data ?? {}) as Record<string, unknown>;
  return {
    projectId,
    since: typeof raw.since === "string" ? raw.since : since,
    total: Number(raw.total ?? 0),
    latestActivityAt: typeof raw.latestActivityAt === "string" ? raw.latestActivityAt : null,
    byAction: Array.isArray(raw.byAction)
      ? (raw.byAction as Array<{ action: string; count: number | string }>).map((a) => ({
          action: a.action,
          count: Number(a.count),
        }))
      : [],
    byActor: Array.isArray(raw.byActor)
      ? (raw.byActor as Array<{ actorId: string; displayName: string | null; count: number | string }>).map((a) => ({
          actorId: a.actorId,
          displayName: a.displayName ?? null,
          count: Number(a.count),
        }))
      : [],
  };
}
