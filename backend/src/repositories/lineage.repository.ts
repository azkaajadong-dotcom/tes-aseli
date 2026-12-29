import "server-only";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { Tables } from "@/types/database";
import type {
  LineageEdge,
  LineageEdgeType,
  LineageNode,
  LineageNodeType,
} from "@/types/lineage";
import { databaseError } from "@/lib/errors/database";
import { executeAllPagesQuery } from "@/lib/api/paged-query";

/**
 * Read-only repository for the Creative Lineage Graph (Phase 5).
 *
 * Nodes and edges are written only by database triggers / domain services (and
 * protected by RLS); readers query through the caller's RLS-scoped client, so
 * a non-member sees nothing. Queries are bounded (node limit) to keep large
 * projects efficient.
 */

const NODE_COLUMNS =
  "id, project_id, node_type, label, description, ref_table, ref_id, origin, approval_status, actor_id, approved_by, approved_at, metadata, created_at" as const;

const EDGE_COLUMNS =
  "id, project_id, source_node_id, target_node_id, edge_type, label, origin, approval_status, actor_id, metadata, created_at" as const;

function mapNode(row: Tables<"lineage_nodes">): LineageNode {
  return {
    id: row.id,
    projectId: row.project_id,
    nodeType: row.node_type as LineageNodeType,
    label: row.label,
    description: row.description,
    refTable: row.ref_table,
    refId: row.ref_id,
    origin: row.origin as LineageNode["origin"],
    approvalStatus: row.approval_status as LineageNode["approvalStatus"],
    actorId: row.actor_id,
    approvedBy: row.approved_by,
    approvedAt: row.approved_at,
    metadata: (row.metadata ?? {}) as Record<string, unknown>,
    createdAt: row.created_at,
  };
}

function mapEdge(row: Tables<"lineage_edges">): LineageEdge {
  return {
    id: row.id,
    projectId: row.project_id,
    sourceNodeId: row.source_node_id,
    targetNodeId: row.target_node_id,
    edgeType: row.edge_type as LineageEdgeType,
    label: row.label,
    origin: row.origin as LineageEdge["origin"],
    approvalStatus: row.approval_status as LineageEdge["approvalStatus"],
    actorId: row.actor_id,
    metadata: (row.metadata ?? {}) as Record<string, unknown>,
    createdAt: row.created_at,
  };
}

export async function listLineageNodes(
  supabase: AppSupabaseClient,
  projectId: string,
  options: { nodeType?: LineageNodeType; limit: number },
): Promise<{ nodes: LineageNode[]; truncated: boolean }> {
  let request = supabase
    .from("lineage_nodes")
    .select(NODE_COLUMNS)
    .eq("project_id", projectId);

  if (options.nodeType) {
    request = request.eq("node_type", options.nodeType);
  }

  // Fetch limit + 1 to detect truncation without a separate count query.
  const { data, error } = await request
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(options.limit + 1);

  if (error) throw databaseError("lineage_nodes.list", error);
  const rows = (data ?? []) as Tables<"lineage_nodes">[];
  const truncated = rows.length > options.limit;
  return { nodes: rows.slice(0, options.limit).map(mapNode), truncated };
}

/**
 * Every edge of a project, read across PostgREST pages.
 *
 * PostgREST caps each response at its server-side `max_rows` (1000 in the
 * local Supabase configuration); a single unbounded request would silently
 * return a truncated edge list. `executeAllPagesQuery` pages deterministically
 * (created_at, id) until the exact total is read or `maxRows` is reached, and
 * reports `truncated: true` when the ceiling stops the read. Database errors
 * propagate as INTERNAL_ERROR — never as a short result.
 *
 * Filtering by a node set is done by the caller in memory: the previous
 * approach of embedding up to 500 node ids in one PostgREST `.or()` filter
 * exceeded the gateway URL limit (HTTP 414) for large filtered graphs.
 */
export async function listLineageEdgesForProject(
  supabase: AppSupabaseClient,
  projectId: string,
  options: { maxRows?: number } = {},
): Promise<{ edges: LineageEdge[]; truncated: boolean }> {
  const query = supabase
    .from("lineage_edges")
    .select(EDGE_COLUMNS, { count: "exact" })
    .eq("project_id", projectId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });

  const { rows, truncated } = await executeAllPagesQuery<Tables<"lineage_edges">>(
    query,
    "lineage_edges.list",
    { maxRows: options.maxRows },
  );
  return { edges: rows.map(mapEdge), truncated };
}

export async function findLineageNodeById(
  supabase: AppSupabaseClient,
  projectId: string,
  nodeId: string,
): Promise<LineageNode | null> {
  const { data, error } = await supabase
    .from("lineage_nodes")
    .select(NODE_COLUMNS)
    .eq("project_id", projectId)
    .eq("id", nodeId)
    .maybeSingle();

  if (error) throw databaseError("lineage_nodes.find", error);
  return data ? mapNode(data as Tables<"lineage_nodes">) : null;
}
