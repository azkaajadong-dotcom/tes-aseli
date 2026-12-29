import type {
  ContentApprovalEntityType,
  ContentApprovalLedgerDecision,
} from "@/schemas/content-approval.schema";

/**
 * Domain types for the Phase R1 content approval workflow.
 *
 * An approval decision is append-only. The entity's current approval state
 * lives on its approved_by / approved_at columns and is only changed together
 * with an audit row in content_approvals (enforced by a database guard
 * trigger).
 */

export interface ContentApproval {
  id: string;
  projectId: string;
  entityType: ContentApprovalEntityType;
  entityId: string;
  reviewerId: string | null;
  decision: ContentApprovalLedgerDecision;
  rationale: string;
  createdAt: string;
}

export interface ContentApprovalResult {
  approval: ContentApproval;
  /** The entity's approval state after applying this decision. */
  approvedBy: string | null;
  approvedAt: string | null;
}

export interface ContentApprovalListResult {
  approvals: ContentApproval[];
  total: number;
}
