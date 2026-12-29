import "server-only";
import type { User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { requireProjectPermission } from "@/lib/auth/authorization";
import { notFound, validationError } from "@/lib/errors/app-error";
import { translateIntegrityError } from "@/lib/errors/database";
import { findConceptById } from "@/repositories/concept.repository";
import { findExtractedElementById } from "@/repositories/extracted-element.repository";
import {
  listContentApprovals,
  recordContentApproval,
} from "@/repositories/content-approval.repository";
import type {
  ContentApprovalDecision,
  ContentApprovalEntityType,
  ListContentApprovalsQuery,
  ReviewContentInput,
} from "@/schemas/content-approval.schema";
import type {
  ContentApprovalListResult,
  ContentApprovalResult,
} from "@/types/content-approval";

/**
 * Content approval workflow service (Phase R1).
 *
 * AI-suggested concepts and AI-extracted elements start unapproved
 * (origin = 'ai_suggestion', approvedBy/approvedAt null). A human reviewer
 * with `content:write` records one explicit decision:
 *   approved -> approvedBy/approvedAt = caller/now, lineage node approved
 *   rejected -> approval fields cleared, lineage node rejected
 *
 * The entity is never silently modified by AI; the decision is appended to
 * content_approvals and applied atomically by the SECURITY DEFINER RPC
 * `review_content_approval`, which re-checks project edit permission and that
 * the entity is an AI suggestion. Human-created content does not need
 * approval and is rejected with 422.
 */

const ENTITY_LABEL: Record<ContentApprovalEntityType, string> = {
  concept: "Concept",
  extracted_element: "Extracted element",
};

async function findApprovalTarget(
  supabase: AppSupabaseClient,
  entityType: ContentApprovalEntityType,
  entityId: string,
): Promise<{ projectId: string; origin: "human" | "ai_suggestion" } | null> {
  if (entityType === "concept") {
    const concept = await findConceptById(supabase, entityId);
    return concept ? { projectId: concept.projectId, origin: concept.origin } : null;
  }
  const element = await findExtractedElementById(supabase, entityId);
  return element ? { projectId: element.projectId, origin: element.origin } : null;
}

export async function reviewContent(
  supabase: AppSupabaseClient,
  user: User,
  entityType: ContentApprovalEntityType,
  entityId: string,
  input: ReviewContentInput,
): Promise<ContentApprovalResult> {
  const target = await findApprovalTarget(supabase, entityType, entityId);
  if (!target) throw notFound(ENTITY_LABEL[entityType]);
  await requireProjectPermission(supabase, user, target.projectId, "content:write");

  if (target.origin !== "ai_suggestion") {
    throw validationError([
      {
        path: "entityId",
        message: "Only AI-suggested content requires human approval; human-created content is already human-authored",
      },
    ]);
  }

  let approval;
  try {
    approval = await recordContentApproval(supabase, {
      entityType,
      entityId,
      decision: input.decision,
      rationale: input.rationale,
    });
  } catch (error) {
    throw translateIntegrityError(error);
  }

  const approved = input.decision === "approved";
  return {
    approval,
    approvedBy: approved ? user.id : null,
    approvedAt: approved ? approval.createdAt : null,
  };
}

export async function listApprovalsForContent(
  supabase: AppSupabaseClient,
  user: User,
  entityType: ContentApprovalEntityType,
  entityId: string,
  query: ListContentApprovalsQuery,
): Promise<ContentApprovalListResult> {
  const target = await findApprovalTarget(supabase, entityType, entityId);
  if (!target) throw notFound(ENTITY_LABEL[entityType]);
  await requireProjectPermission(supabase, user, target.projectId, "content:read");
  return listContentApprovals(supabase, entityType, entityId, query);
}

export type { ContentApprovalDecision };
