import "server-only";
import type { User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { requireProjectPermission } from "@/lib/auth/authorization";
import { notFound } from "@/lib/errors/app-error";
import {
  findLineageNodeById,
  listLineageEdgesForProject,
  listLineageNodes,
} from "@/repositories/lineage.repository";
import type {
  LineageGraphQuery,
  LineagePathQuery,
} from "@/schemas/lineage.schema";
import type {
  LineageEdge,
  LineageGraph,
  LineageNode,
  LineagePathResult,
} from "@/types/lineage";

/**
 * Creative Lineage Graph service (Phase 5) — read-only.
 *
 * The graph is assembled from `lineage_nodes` and `lineage_edges` for one
 * project, RLS-scoped and bounded. Traversal follows edge direction
 * (source -> target); a path query finds the shortest directed path between two
 * nodes using a bounded breadth-first search (edges are project-scoped and
 * capped by the project graph ceiling).
 */

const MAX_PATH_EDGES = 2000;
/** Ceiling for the project edge read in one graph response (paged reads). */
const MAX_GRAPH_EDGES = 5000;

export async function getProjectLineageGraph(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  query: LineageGraphQuery,
): Promise<LineageGraph> {
  await requireProjectPermission(supabase, user, projectId, "content:read");

  const { nodes, truncated: nodesTruncated } = await listLineageNodes(supabase, projectId, {
    nodeType: query.nodeType,
    limit: query.limit,
  });

  // Edges are always read for the project through the paged reader (PostgREST
  // caps a response at max_rows), then limited to the returned node set so
  // filtering by nodeType stays consistent (an edge whose endpoint was
  // filtered out is omitted). A truncated edge read is reported, never hidden.
  const { edges, truncated: edgesTruncated } = await listLineageEdgesForProject(
    supabase,
    projectId,
    { maxRows: MAX_GRAPH_EDGES },
  );

  const allowedIds = new Set(nodes.map((n) => n.id));
  const scopedEdges = edges.filter(
    (e) => allowedIds.has(e.sourceNodeId) && allowedIds.has(e.targetNodeId),
  );

  return {
    projectId,
    nodes,
    edges: scopedEdges,
    truncated: nodesTruncated || edgesTruncated,
  };
}

export async function getLineagePath(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  query: LineagePathQuery,
): Promise<LineagePathResult> {
  await requireProjectPermission(supabase, user, projectId, "content:read");

  // Both endpoints must belong to this project (RLS already hides others).
  const [fromNode, toNode] = await Promise.all([
    findLineageNodeById(supabase, projectId, query.from),
    findLineageNodeById(supabase, projectId, query.to),
  ]);
  if (!fromNode || !toNode) throw notFound("Lineage node");

  if (query.from === query.to) {
    return { projectId, nodes: [fromNode], edges: [], found: true, truncated: false };
  }

  const { nodes: allNodes, truncated: nodesTruncated } = await listLineageNodes(supabase, projectId, {
    limit: 500,
  });
  const nodeById = new Map(allNodes.map((n) => [n.id, n]));
  const { edges, truncated: edgesTruncated } = await listLineageEdgesForProject(
    supabase,
    projectId,
    { maxRows: MAX_GRAPH_EDGES },
  );
  const graphIncomplete = nodesTruncated || edgesTruncated;

  // Build adjacency list (directed source -> target).
  const outgoing = new Map<string, LineageEdge[]>();
  for (const edge of edges) {
    const list = outgoing.get(edge.sourceNodeId) ?? [];
    list.push(edge);
    outgoing.set(edge.sourceNodeId, list);
  }

  // Bounded BFS with parent pointers.
  const visited = new Set<string>([query.from]);
  const parentEdge = new Map<string, LineageEdge>();
  let frontier: string[] = [query.from];
  let steps = 0;

  while (frontier.length > 0 && steps < MAX_PATH_EDGES) {
    const next: string[] = [];
    for (const nodeId of frontier) {
      for (const edge of outgoing.get(nodeId) ?? []) {
        if (visited.has(edge.targetNodeId)) continue;
        visited.add(edge.targetNodeId);
        parentEdge.set(edge.targetNodeId, edge);
        steps += 1;
        if (edge.targetNodeId === query.to) {
          return { ...buildPath(projectId, query, nodeById, parentEdge), truncated: graphIncomplete };
        }
        next.push(edge.targetNodeId);
      }
    }
    frontier = next;
  }

  // `truncated` tells the caller the path search ran on an incomplete graph
  // (node, edge or BFS traversal ceiling reached), so "not found" may not be
  // conclusive. The traversal cap (MAX_PATH_EDGES) is reported too — without
  // it an exhausted search would be presented as a definitive "no path".
  const traversalCapped = steps >= MAX_PATH_EDGES;
  return {
    projectId,
    nodes: [],
    edges: [],
    found: false,
    truncated: graphIncomplete || traversalCapped,
  };
}

function buildPath(
  projectId: string,
  query: LineagePathQuery,
  nodeById: Map<string, LineageNode>,
  parentEdge: Map<string, LineageEdge>,
): LineagePathResult {
  const pathEdges: LineageEdge[] = [];
  const pathNodeIds: string[] = [query.to];
  let cursor = query.to;

  while (cursor !== query.from) {
    const edge = parentEdge.get(cursor);
    if (!edge) break;
    pathEdges.push(edge);
    cursor = edge.sourceNodeId;
    pathNodeIds.push(cursor);
  }

  pathEdges.reverse();
  pathNodeIds.reverse();
  const nodes = pathNodeIds
    .map((id) => nodeById.get(id))
    .filter((n): n is LineageNode => Boolean(n));

  return { projectId, nodes, edges: pathEdges, found: true, truncated: false };
}
