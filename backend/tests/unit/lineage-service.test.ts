import { describe, expect, it, vi, beforeEach } from "vitest";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { User } from "@supabase/supabase-js";
import type { LineageEdge, LineageNode } from "@/types/lineage";

/**
 * Unit tests for the Creative Lineage Graph service with mocked repositories.
 * Real Postgres/RLS behaviour is covered in
 * tests/integration/api-lineage.test.ts.
 */

const requireProjectPermission = vi.fn();
const findLineageNodeById = vi.fn();
const listLineageNodes = vi.fn();
const listLineageEdgesForProject = vi.fn();

vi.mock("@/lib/auth/authorization", () => ({
  requireProjectPermission: (...args: unknown[]) => requireProjectPermission(...args),
}));
vi.mock("@/repositories/lineage.repository", () => ({
  findLineageNodeById: (...args: unknown[]) => findLineageNodeById(...args),
  listLineageNodes: (...args: unknown[]) => listLineageNodes(...args),
  listLineageEdgesForProject: (...args: unknown[]) => listLineageEdgesForProject(...args),
}));

const user = { id: "user-1" } as User;
const supabase = {} as unknown as AppSupabaseClient;

function node(id: string, overrides: Partial<LineageNode> = {}): LineageNode {
  return {
    id,
    projectId: "project-1",
    nodeType: "ANALYSIS",
    label: id,
    description: null,
    refTable: null,
    refId: null,
    origin: "ai_suggestion",
    approvalStatus: "pending",
    actorId: null,
    approvedBy: null,
    approvedAt: null,
    metadata: {},
    createdAt: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function edge(id: string, source: string, target: string): LineageEdge {
  return {
    id,
    projectId: "project-1",
    sourceNodeId: source,
    targetNodeId: target,
    edgeType: "DERIVED_FROM",
    label: null,
    origin: "ai_suggestion",
    approvalStatus: "pending",
    actorId: null,
    metadata: {},
    createdAt: "2026-01-01T00:00:00Z",
  };
}

describe("creative lineage graph service (mocked)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireProjectPermission.mockResolvedValue({ projectId: "project-1", userId: "user-1", role: "viewer" });
  });

  it("getProjectLineageGraph returns the project's nodes and edges scoped to the returned node set", async () => {
    const { getProjectLineageGraph } = await import("@/services/lineage.service");
    listLineageNodes.mockResolvedValue({ nodes: [node("a"), node("b")], truncated: false });
    listLineageEdgesForProject.mockResolvedValue({
      edges: [
        edge("e1", "a", "b"),
        edge("e2", "b", "c"), // endpoint c not in the returned node set -> excluded
      ],
      truncated: false,
    });
    const graph = await getProjectLineageGraph(supabase, user, "project-1", { limit: 500 });
    expect(requireProjectPermission).toHaveBeenCalledWith(supabase, user, "project-1", "content:read");
    expect(graph.nodes.map((n) => n.id)).toEqual(["a", "b"]);
    expect(graph.edges.map((e) => e.id)).toEqual(["e1"]);
    expect(graph.truncated).toBe(false);
  });

  it("getProjectLineageGraph with nodeType filters nodes and edges to the returned node set (paged edge read, no large id filter)", async () => {
    const { getProjectLineageGraph } = await import("@/services/lineage.service");
    listLineageNodes.mockResolvedValue({ nodes: [node("a", { nodeType: "ANALYSIS" })], truncated: true });
    listLineageEdgesForProject.mockResolvedValue({
      edges: [edge("e1", "a", "b")], // b filtered out
      truncated: false,
    });
    const graph = await getProjectLineageGraph(supabase, user, "project-1", { nodeType: "ANALYSIS", limit: 1 });
    expect(listLineageEdgesForProject).toHaveBeenCalledWith(supabase, "project-1", { maxRows: 5000 });
    expect(graph.truncated).toBe(true);
    expect(graph.edges).toEqual([]);
  });

  it("getProjectLineageGraph reports truncation when the paged edge read hits its ceiling, and keeps edges otherwise", async () => {
    const { getProjectLineageGraph } = await import("@/services/lineage.service");
    listLineageNodes.mockResolvedValue({ nodes: [node("a"), node("b")], truncated: false });
    listLineageEdgesForProject.mockResolvedValue({ edges: [edge("e1", "a", "b")], truncated: true });
    const graph = await getProjectLineageGraph(supabase, user, "project-1", { limit: 500 });
    expect(graph.truncated).toBe(true);
    expect(graph.edges.map((e) => e.id)).toEqual(["e1"]);
  });

  it("getLineagePath returns the shortest directed path between two nodes", async () => {
    const { getLineagePath } = await import("@/services/lineage.service");
    findLineageNodeById.mockImplementation(async (_s: unknown, _p: string, id: string) =>
      id === "a" || id === "d" ? node(id) : null,
    );
    listLineageNodes.mockResolvedValue({ nodes: [node("a"), node("b"), node("c"), node("d")], truncated: false });
    listLineageEdgesForProject.mockResolvedValue({
      edges: [
        edge("e1", "a", "b"),
        edge("e2", "b", "c"),
        edge("e3", "c", "d"),
        edge("e4", "a", "c"), // shorter route a -> c -> d
      ],
      truncated: false,
    });
    const result = await getLineagePath(supabase, user, "project-1", { from: "a", to: "d" });
    expect(result.found).toBe(true);
    expect(result.nodes.map((n) => n.id)).toEqual(["a", "c", "d"]);
    expect(result.edges.map((e) => e.id)).toEqual(["e4", "e3"]);
    expect(result.truncated).toBe(false);
  });

  it("getLineagePath returns found:false when no directed path exists (does not traverse reversed edges)", async () => {
    const { getLineagePath } = await import("@/services/lineage.service");
    findLineageNodeById.mockImplementation(async (_s: unknown, _p: string, id: string) => node(id));
    listLineageNodes.mockResolvedValue({ nodes: [node("a"), node("b")], truncated: false });
    // Edge is b -> a only; a -> b has no directed path.
    listLineageEdgesForProject.mockResolvedValue({ edges: [edge("e1", "b", "a")], truncated: false });
    const result = await getLineagePath(supabase, user, "project-1", { from: "a", to: "b" });
    expect(result).toEqual({ projectId: "project-1", nodes: [], edges: [], found: false, truncated: false });
  });

  it("getLineagePath reports truncated:true when the graph ceiling was reached (not-found is not conclusive)", async () => {
    const { getLineagePath } = await import("@/services/lineage.service");
    findLineageNodeById.mockImplementation(async (_s: unknown, _p: string, id: string) => node(id));
    listLineageNodes.mockResolvedValue({ nodes: [node("a"), node("b")], truncated: false });
    listLineageEdgesForProject.mockResolvedValue({ edges: [], truncated: true });
    const result = await getLineagePath(supabase, user, "project-1", { from: "a", to: "b" });
    expect(result).toMatchObject({ found: false, truncated: true });
  });

  it("getLineagePath reports truncated:true when the BFS traversal cap is reached (exhausted search is not conclusive)", async () => {
    const { getLineagePath } = await import("@/services/lineage.service");
    findLineageNodeById.mockImplementation(async (_s: unknown, _p: string, id: string) =>
      id === "n0" || id === "unreachable" ? node(id) : null,
    );
    // A chain of 2005 nodes, each with one outgoing edge: the BFS stops at the
    // MAX_PATH_EDGES (2000) cap before reaching the end, so "not found" is
    // reported with truncated: true.
    const chain = Array.from({ length: 2006 }, (_, i) => node(`n${i}`));
    listLineageNodes.mockResolvedValue({ nodes: chain, truncated: false });
    listLineageEdgesForProject.mockResolvedValue({
      edges: Array.from({ length: 2005 }, (_, i) => edge(`e${i}`, `n${i}`, `n${i + 1}`)),
      truncated: false,
    });
    const result = await getLineagePath(supabase, user, "project-1", { from: "n0", to: "unreachable" });
    expect(result.found).toBe(false);
    expect(result.truncated).toBe(true);
  });

  it("getLineagePath returns the single node for from === to", async () => {
    const { getLineagePath } = await import("@/services/lineage.service");
    findLineageNodeById.mockResolvedValue(node("a"));
    const result = await getLineagePath(supabase, user, "project-1", { from: "a", to: "a" });
    expect(result.found).toBe(true);
    expect(result.nodes.map((n) => n.id)).toEqual(["a"]);
    expect(result.edges).toEqual([]);
    expect(result.truncated).toBe(false);
    expect(listLineageEdgesForProject).not.toHaveBeenCalled();
  });

  it("getLineagePath returns NOT_FOUND when an endpoint is not in the project", async () => {
    const { getLineagePath } = await import("@/services/lineage.service");
    findLineageNodeById.mockImplementation(async (_s: unknown, _p: string, id: string) =>
      id === "a" ? node(id) : null,
    );
    await expect(
      getLineagePath(supabase, user, "project-1", { from: "a", to: "missing" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
