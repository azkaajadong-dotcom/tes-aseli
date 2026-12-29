import "server-only";
import type { User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { requireProjectPermission, getProjectMembership } from "@/lib/auth/authorization";
import { forbidden, notFound, validationError } from "@/lib/errors/app-error";
import { translateIntegrityError } from "@/lib/errors/database";
import {
  deleteCommentById,
  findCommentById,
  getProjectActivitySummary,
  insertComment,
  listActivityForProject,
  listCommentsForProject,
  listProjectContributors,
  updateCommentBody,
} from "@/repositories/collaboration.repository";
import type {
  ActivitySummaryQuery,
  CommentTargetType,
  CreateCommentInput,
  ListActivityQuery,
  ListProjectCommentsQuery,
  UpdateCommentInput,
} from "@/schemas/collaboration.schema";
import type {
  ActivityListResult,
  ActivitySummary,
  Comment,
  CommentListResult,
  ContributorSummary,
} from "@/types/collaboration";

/**
 * Collaboration service (Phase 8).
 *
 * - Comments: any project member (`comment:write`) may comment; the author is
 *   always the authenticated session user. The target must belong to the same
 *   project (checked with the caller's RLS client and again by the DB trigger).
 *   Only the author or a project manager (owner/admin) may edit or delete a
 *   comment; the author/target/project are immutable.
 * - Activity history: append-only, written ONLY by database triggers on real
 *   actions (comments, decisions, analyses, evaluations, evidence, blueprints,
 *   assistant/analysis runs, membership changes, …). Clients can never insert
 *   or modify activity rows, so contributor attribution cannot be fabricated.
 * - Contributors and activity summary are derived from those rows and exposed
 *   through member-only RPCs; a missing activity timestamp is returned as
 *   null (never invented).
 */

const TARGET_TABLES: Record<CommentTargetType, string | null> = {
  project: null,
  idea: "ideas",
  reference: "references",
  extracted_element: "extracted_elements",
  concept: "concepts",
  evaluation: "evaluations",
  evidence: "evidence_records",
  blueprint: "blueprints",
};

async function assertCommentTarget(
  supabase: AppSupabaseClient,
  projectId: string,
  targetType: CommentTargetType,
  targetId: string,
): Promise<void> {
  if (targetType === "project") {
    if (targetId !== projectId) throw notFound("Comment target");
    return;
  }
  const table = TARGET_TABLES[targetType];
  if (!table) throw notFound("Comment target");
  const { data, error } = await supabase
    .from(table as "ideas")
    .select("id")
    .eq("id", targetId)
    .eq("project_id", projectId)
    .maybeSingle();
  if (error) throw notFound("Comment target");
  if (!data) throw notFound("Comment target");
}

function canModerate(role: string): boolean {
  return role === "owner" || role === "admin";
}

export async function createComment(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  input: CreateCommentInput,
): Promise<Comment> {
  await requireProjectPermission(supabase, user, projectId, "comment:write");
  await assertCommentTarget(supabase, projectId, input.targetType, input.targetId);

  if (input.parentCommentId) {
    const parent = await findCommentById(supabase, input.parentCommentId);
    if (!parent || parent.projectId !== projectId) throw notFound("Parent comment");
    if (parent.targetType !== input.targetType || parent.targetId !== input.targetId) {
      throw validationError([
        {
          path: "parentCommentId",
          message: "A reply must stay on the same comment target",
        },
      ]);
    }
  }

  try {
    return await insertComment(supabase, {
      project_id: projectId,
      target_type: input.targetType,
      target_id: input.targetId,
      parent_comment_id: input.parentCommentId ?? null,
      author_id: user.id,
      body: input.body,
    });
  } catch (error) {
    throw translateIntegrityError(error);
  }
}

export async function listProjectComments(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  query: ListProjectCommentsQuery,
): Promise<CommentListResult> {
  await requireProjectPermission(supabase, user, projectId, "content:read");
  return listCommentsForProject(supabase, projectId, query);
}

async function requireCommentModerator(
  supabase: AppSupabaseClient,
  user: User,
  commentId: string,
): Promise<Comment> {
  const comment = await findCommentById(supabase, commentId);
  if (!comment) throw notFound("Comment");
  const membership = await requireProjectPermission(
    supabase,
    user,
    comment.projectId,
    "comment:write",
  );
  if (comment.authorId !== user.id && !canModerate(membership.role)) {
    throw forbidden("Only the comment author or a project manager can change this comment");
  }
  return comment;
}

export async function updateComment(
  supabase: AppSupabaseClient,
  user: User,
  commentId: string,
  input: UpdateCommentInput,
): Promise<Comment> {
  await requireCommentModerator(supabase, user, commentId);
  try {
    const updated = await updateCommentBody(supabase, commentId, input.body);
    if (!updated) throw notFound("Comment");
    return updated;
  } catch (error) {
    throw translateIntegrityError(error);
  }
}

export async function deleteComment(
  supabase: AppSupabaseClient,
  user: User,
  commentId: string,
): Promise<void> {
  await requireCommentModerator(supabase, user, commentId);
  const deleted = await deleteCommentById(supabase, commentId);
  if (!deleted) throw notFound("Comment");
}

export async function listProjectActivity(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  query: ListActivityQuery,
): Promise<ActivityListResult> {
  await requireProjectPermission(supabase, user, projectId, "content:read");
  return listActivityForProject(supabase, projectId, query);
}

export async function getProjectContributors(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
): Promise<ContributorSummary[]> {
  await requireProjectPermission(supabase, user, projectId, "content:read");
  return listProjectContributors(supabase, projectId);
}

export async function getActivitySummary(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  query: ActivitySummaryQuery,
): Promise<ActivitySummary> {
  await requireProjectPermission(supabase, user, projectId, "content:read");
  const since = new Date(Date.now() - query.days * 24 * 60 * 60 * 1000).toISOString();
  return getProjectActivitySummary(supabase, projectId, since);
}

/** Exposed for tests: whether a user may moderate comments in a project. */
export async function userCanModerateComments(
  supabase: AppSupabaseClient,
  projectId: string,
  userId: string,
): Promise<boolean> {
  const membership = await getProjectMembership(supabase, projectId, userId);
  return membership ? canModerate(membership.role) : false;
}
