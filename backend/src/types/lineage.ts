import type { Tables } from "@/types/database";

/** Domain types for the Creative Lineage Graph (Phase 5). */

export type LineageNodeType = Tables<"lineage_nodes">["node_type"];
export type LineageEdgeType = Tables<"lineage_edges">["edge_type"];

export interface LineageNode {
  id: string;
  projectId: string;
  nodeType: LineageNodeType;
  label: string;
  description: string | null;
  refTable: string | null;
  refId: string | null;
  origin: "human" | "ai_suggestion";
  approvalStatus: "pending" | "approved" | "rejected";
  actorId: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface LineageEdge {
  id: string;
  projectId: string;
  sourceNodeId: string;
  targetNodeId: string;
  edgeType: LineageEdgeType;
  label: string | null;
  origin: "human" | "ai_suggestion";
  approvalStatus: "pending" | "approved" | "rejected";
  actorId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface LineageGraph {
  projectId: string;
  nodes: LineageNode[];
  edges: LineageEdge[];
  /** True when the query hit the configured node/edge ceiling. */
  truncated: boolean;
}

export interface LineagePathResult {
  projectId: string;
  /** Nodes along the path from `fromNodeId` to `toNodeId`, inclusive. */
  nodes: LineageNode[];
  /** Edges traversed along the path. */
  edges: LineageEdge[];
  found: boolean;
  /**
   * True when the project graph exceeded the node/edge ceiling and the search
   * ran on an incomplete graph: `found: false` is then not conclusive.
   */
  truncated: boolean;
}
