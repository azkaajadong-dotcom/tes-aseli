import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  apiAvailable,
  cleanupUsers,
  createAdminClient,
  registerTestUser,
  requireApiPrerequisites,
  startApiServer,
  type ApiClient,
  type TestUser,
} from "./api-harness";

/**
 * Phase P — lineage graph pagination boundaries (real PostgREST).
 *
 * Regression coverage for two defects in the lineage graph read path:
 *  1. A nodeType-filtered graph embedded every returned node id into one
 *     PostgREST `.or()` filter; with enough nodes the URL exceeded the
 *     gateway limit (HTTP 414 -> 500). The graph now reads the project's edges
 *     through the paged reader and filters by node set in memory.
 *  2. A project with more than max_rows (1000) edges was silently truncated by
 *     PostgREST. The paged reader returns the complete set up to its ceiling
 *     and reports `truncated: true` when the ceiling (5000) is reached.
 */

const REQUIRE_DB = process.env.KARSAVENA_REQUIRE_DB === "1";

await requireApiPrerequisites();
const available = await apiAvailable();
const describeApi = REQUIRE_DB ? describe : describe.skipIf(!available);

interface GraphNode {
  id: string;
  nodeType: string;
  label: string;
}

interface GraphEdge {
  id: string;
  sourceNodeId: string;
  targetNodeId: string;
  edgeType: string;
}

describeApi("Phase P — lineage graph pagination boundaries", () => {
  let client: ApiClient;
  let admin: Awaited<ReturnType<typeof createAdminClient>>;
  const createdEmails: string[] = [];

  const api = <T = unknown>(jar: TestUser["jar"] | null, method: string, path: string, body?: unknown) =>
    client.api<T>(jar, method, path, body);

  /** Insert lineage nodes directly (privileged fixture) and return their ids. */
  async function insertNodes(
    projectId: string,
    nodeType: string,
    count: number,
    labelPrefix: string,
  ): Promise<string[]> {
    const result = await admin.query<{ id: string }>(
      `insert into public.lineage_nodes (project_id, node_type, label)
       select $1, $2::public.lineage_node_type, $3 || ' ' || g from generate_series(1, $4) g
       returning id`,
      [projectId, nodeType, labelPrefix, count],
    );
    return result.rows.map((r) => r.id);
  }

  beforeAll(async () => {
    admin = await createAdminClient();
    client = await startApiServer();
  }, 60000);

  afterAll(async () => {
    await client?.stop();
    if (admin) {
      await cleanupUsers(admin, createdEmails);
      await admin.end();
    }
  });

  it("serves a nodeType-filtered graph with 150 nodes without a URL-length error and keeps only in-set edges", async () => {
    const owner = await registerTestUser(client, "lin-page-owner", createdEmails);
    const projectRes = await api<{ data: { id: string } }>(owner.jar, "POST", "/api/projects", { name: "Lineage Pagination" });
    expect(projectRes.status).toBe(201);
    const projectId = projectRes.body.data.id;

    const analysisNodes = await insertNodes(projectId, "ANALYSIS", 150, "Analysis");
    const ideaNodes = await insertNodes(projectId, "RAW_IDEA", 2, "Idea");

    // 150 ANALYSIS nodes (enough that the old .or() filter exceeded 8 KB) and
    // edges: 150 ANALYSIS->ANALYSIS + 150 ANALYSIS->RAW_IDEA.
    await admin.query(
      `insert into public.lineage_edges (project_id, source_node_id, target_node_id, edge_type)
       select $1, a.id, b.id, 'DERIVED_FROM'::public.lineage_edge_type
       from unnest($2::uuid[]) with ordinality a(id, ord)
       join unnest($2::uuid[]) with ordinality b(id, ord) on b.ord = a.ord + 1`,
      [projectId, analysisNodes],
    );
    await admin.query(
      `insert into public.lineage_edges (project_id, source_node_id, target_node_id, edge_type)
       select $1, a.id, $2::uuid, 'INSPIRED_BY'::public.lineage_edge_type
       from unnest($3::uuid[]) a(id)`,
      [projectId, ideaNodes[0], analysisNodes],
    );

    const filtered = await api<{ data: { nodes: GraphNode[]; edges: GraphEdge[]; truncated: boolean } }>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/lineage?nodeType=ANALYSIS&limit=500`,
    );
    expect(filtered.status).toBe(200);
    expect(filtered.body.data.nodes).toHaveLength(150);
    expect(filtered.body.data.truncated).toBe(false);
    // Only edges whose BOTH endpoints are in the returned set: the 149
    // ANALYSIS->ANALYSIS chain links; the ANALYSIS->RAW_IDEA edges are excluded
    // because the RAW_IDEA nodes are filtered out.
    expect(filtered.body.data.edges).toHaveLength(149);
    expect(filtered.body.data.edges.every((e) => e.edgeType === "DERIVED_FROM")).toBe(true);

    // The unfiltered graph sees all nodes and all 299 edges.
    const full = await api<{ data: { nodes: GraphNode[]; edges: GraphEdge[] } }>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/lineage?limit=500`,
    );
    expect(full.status).toBe(200);
    expect(full.body.data.edges).toHaveLength(299);
  }, 60000);

  it("returns more than 1000 edges (past PostgREST max_rows) by paging, and reports truncation at the 5000-edge ceiling", async () => {
    const owner = await registerTestUser(client, "lin-cap-owner", createdEmails);
    const projectRes = await api<{ data: { id: string } }>(owner.jar, "POST", "/api/projects", { name: "Lineage Edge Cap" });
    expect(projectRes.status).toBe(201);
    const projectId = projectRes.body.data.id;

    // 40 nodes -> 40*39 = 1560 ordered pairs; with 7 edge types that is 10920
    // possible distinct edges. Insert 1200 first (above max_rows = 1000).
    const nodes = await insertNodes(projectId, "CONCEPT", 40, "Concept");
    const edgeTypes = [
      "DERIVED_FROM",
      "INSPIRED_BY",
      "EXTRACTED_FROM",
      "TRANSFORMED_INTO",
      "SELECTED_AS",
      "VALIDATED_BY",
      "CONTRIBUTED_TO",
    ];
    await admin.query(
      `insert into public.lineage_edges (project_id, source_node_id, target_node_id, edge_type)
       select $1, s.id, t.id, e.edge_type::public.lineage_edge_type
       from unnest($2::uuid[]) with ordinality s(id, so)
       cross join unnest($2::uuid[]) with ordinality t(id, tord)
       cross join unnest($3::text[]) as e(edge_type)
       where s.id <> t.id
       order by e.edge_type, s.so, t.tord
       limit 1200`,
      [projectId, nodes, edgeTypes.slice(0, 2)],
    );

    const graph = await api<{ data: { nodes: GraphNode[]; edges: GraphEdge[]; truncated: boolean } }>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/lineage?limit=500`,
    );
    expect(graph.status).toBe(200);
    expect(graph.body.data.nodes).toHaveLength(40);
    expect(graph.body.data.edges).toHaveLength(1200);
    expect(graph.body.data.truncated).toBe(false);

    // Add more edges beyond the 5000 ceiling: the read is capped and the
    // response says so instead of silently presenting a partial graph.
    // Disjoint edge types (not used above) so no unique (source, target, type)
    // tuple repeats: 5 types * 1560 pairs = 7800 available, take 4200.
    await admin.query(
      `insert into public.lineage_edges (project_id, source_node_id, target_node_id, edge_type)
       select $1, s.id, t.id, e.edge_type::public.lineage_edge_type
       from unnest($2::uuid[]) with ordinality s(id, so)
       cross join unnest($2::uuid[]) with ordinality t(id, tord)
       cross join unnest($3::text[]) as e(edge_type)
       where s.id <> t.id
       order by e.edge_type, s.so, t.tord
       limit 4200`,
      [projectId, nodes, edgeTypes.slice(2)],
    );
    const capped = await api<{ data: { edges: GraphEdge[]; truncated: boolean } }>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/lineage?limit=500`,
    );
    expect(capped.status).toBe(200);
    expect(capped.body.data.edges).toHaveLength(5000);
    expect(capped.body.data.truncated).toBe(true);
  }, 60000);
});
