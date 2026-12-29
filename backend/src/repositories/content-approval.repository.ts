import "server-only";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { Tables } from "@/types/database";
import type {
  ContentApprovalDecision,
  ContentApprovalEntityType,
  ContentApprovalLedgerDecision,
} from "@/schemas/content-approval.schema";
import type { ContentApproval } from "@/types/content-approval";
import { databaseError } from "@/lib/errors/database";
import { executePagedQuery } from "@/lib/api/paged-query";


/**
 * Repository for the Phase R1 content approval ledger.
 *
 * The current approval state lives on the entity row (concepts /
 * extracted_elements) and is changed only atomically by the SECURITY DEFINER
 * RPC `review_content_approval`, which also appends the audit row and mirrors
 * the decision onto the lineage node. This repository reads the audit trail
 * and calls the RPC; there are no update functions on content_approvals.
 */

const APPROVAL_COLUMNS =
  "id, project_id, entity_type, entity_id, reviewer_id, decision, rationale, created_at" as const;

function mapApproval(row: Tables<"content_approvals">): ContentApproval {
  return {
    id: row.id,
    projectId: row.project_id,
    entityType: row.entity_type as ContentApprovalEntityType,
    entityId: row.entity_id,
    reviewerId: row.reviewer_id,
    decision: row.decision as ContentApprovalLedgerDecision,
    rationale: row.rationale,
    createdAt: row.created_at,
  };
}

export async function recordContentApproval(
  supabase: AppSupabaseClient,
  input: {
    entityType: ContentApprovalEntityType;
    entityId: string;
    decision: ContentApprovalDecision;
    rationale: string;
  },
): Promise<ContentApproval> {
  const { data, error } = await supabase.rpc("review_content_approval", {
    p_entity_type: input.entityType,
    p_entity_id: input.entityId,
    p_decision: input.decision,
    p_rationale: input.rationale,
  });

  if (error) throw databaseError("content_approvals.review", error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw databaseError("content_approvals.review", error ?? "no row returned");
  return mapApproval(row as Tables<"content_approvals">);
}

export async function listContentApprovals(
  supabase: AppSupabaseClient,
  entityType: ContentApprovalEntityType,
  entityId: string,
  query: { page: number; pageSize: number; order: "asc" | "desc" },
): Promise<{ approvals: ContentApproval[]; total: number }> {
  const request = supabase
    .from("content_approvals")
    .select(APPROVAL_COLUMNS, { count: "exact" })
    .eq("entity_type", entityType)
    .eq("entity_id", entityId)
    .order("created_at", { ascending: query.order === "asc" });

  const { rows, total } = await executePagedQuery<Tables<"content_approvals">>(
    request,
    query.page,
    query.pageSize,
    "content_approvals.list",
  );
  return { approvals: rows.map(mapApproval), total };
}
