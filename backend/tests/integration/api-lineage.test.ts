import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import {
  apiAvailable,
  cleanupUsers,
  createAdminClient,
  localSupabaseEnv,
  registerTestUser,
  requireApiPrerequisites,
  startApiServer,
  type ApiClient,
  type CookieJar,
  type TestUser,
} from "./api-harness";
import { startMockProvider, validIdeaDnaJson, type MockProvider } from "./mock-provider";

/**
 * End-to-end API tests for Phase 5 — Creative Lineage Graph (read-only).
 * Analyses created through the real endpoints produce lineage nodes/edges via
 * database triggers; the graph endpoints expose them RLS-scoped and bounded.
 */

const REQUIRE_DB = process.env.KARSAVENA_REQUIRE_DB === "1";

await requireApiPrerequisites();
const available = await apiAvailable();
const describeApi = REQUIRE_DB ? describe : describe.skipIf(!available);

const PRICING = JSON.stringify({
  version: "test-v1",
  effectiveDate: "2026-01-01",
  currency: "USD",
  models: { "mock/balanced": { inputPerMillion: 0.5, outputPerMillion: 1 } },
});

interface GraphNode {
  id: string;
  nodeType: string;
  label: string;
  origin: string;
  approvalStatus: string;
  refTable: string | null;
  refId: string | null;
}

interface GraphEdge {
  id: string;
  sourceNodeId: string;
  targetNodeId: string;
  edgeType: string;
  origin: string;
  approvalStatus: string;
}

describeApi("Phase 5 API — creative lineage graph", () => {
  let mock: MockProvider;
  let client: ApiClient;
  let admin: Awaited<ReturnType<typeof createAdminClient>>;
  const createdEmails: string[] = [];
  const supabaseEnv = localSupabaseEnv();
  const serviceRoleKey = supabaseEnv?.SERVICE_ROLE_KEY ?? "";

  function baseEnv(overrides: Record<string, string> = {}): Record<string, string> {
    return {
      NEXROUTER_API_KEY: "test-key-not-real",
      NEXROUTER_BASE_URL: mock.baseUrl,
      NEXROUTER_MODEL_BALANCED: "mock/balanced",
      NEXROUTER_MAX_RETRIES: "0",
      NEXROUTER_PRICING: PRICING,
      NEXROUTER_MODEL_CAPABILITIES: JSON.stringify({ "mock/balanced": { structuredOutputs: true } }),
      SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey,
      ...overrides,
    };
  }

  const api = <T = unknown>(
    jar: CookieJar | null,
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) => client.api<T>(jar, method, path, body, headers);

  async function registerUser(label: string): Promise<TestUser> {
    return registerTestUser(client, label, createdEmails);
  }

  async function createProject(owner: TestUser, name = "Lineage Project"): Promise<string> {
    const result = await api<{ data: { id: string } }>(owner.jar, "POST", "/api/projects", { name });
    expect(result.status).toBe(201);
    return result.body.data.id;
  }

  async function createIdea(owner: TestUser, projectId: string) {
    const result = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/ideas`, {
      title: "Solar backpack",
      rawIdea: "A backpack with solar panels for charging devices outdoors",
    });
    expect(result.status).toBe(201);
    return result.body.data.id;
  }

  async function createDna(owner: TestUser, ideaId: string): Promise<string> {
    const result = await api<{ data: { analysis: { id: string } } }>(
      owner.jar,
      "POST",
      `/api/ideas/${ideaId}/dna`,
      {},
      { "Idempotency-Key": crypto.randomUUID() },
    );
    expect(result.status).toBe(201);
    return result.body.data.analysis.id;
  }

  beforeAll(async () => {
    mock = await startMockProvider(() => ({ content: validIdeaDnaJson() }));
    admin = await createAdminClient();
    client = await startApiServer(baseEnv());
  }, 60000);

  beforeEach(() => {
    mock.requests.length = 0;
    mock.setHandler(() => ({ content: validIdeaDnaJson() }));
  });

  afterAll(async () => {
    await client?.stop();
    await mock?.close();
    if (admin) {
      await cleanupUsers(admin, createdEmails);
      await admin.end();
    }
  });

  it("returns the lineage graph with version -> analysis nodes and a DERIVED_FROM edge", async () => {
    const owner = await registerUser("lin-graph-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);
    await createDna(owner, ideaId);

    const graph = await api<{ data: { projectId: string; nodes: GraphNode[]; edges: GraphEdge[]; truncated: boolean } }>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/lineage`,
    );
    expect(graph.status).toBe(200);
    expect(graph.body.data.projectId).toBe(projectId);
    expect(graph.body.data.truncated).toBe(false);
    const types = graph.body.data.nodes.map((n) => n.nodeType).sort();
    expect(types).toEqual(["ANALYSIS", "RAW_IDEA"]);
    expect(graph.body.data.edges).toHaveLength(1);
    expect(graph.body.data.edges[0]).toMatchObject({ edgeType: "DERIVED_FROM", origin: "ai_suggestion", approvalStatus: "pending" });

    // The DERIVED_FROM edge points analysis -> idea version.
    const edge = graph.body.data.edges[0]!;
    const source = graph.body.data.nodes.find((n) => n.id === edge.sourceNodeId)!;
    const target = graph.body.data.nodes.find((n) => n.id === edge.targetNodeId)!;
    expect(source.nodeType).toBe("ANALYSIS");
    expect(target.nodeType).toBe("RAW_IDEA");
  });

  it("supports nodeType filtering and node limit (truncated flag)", async () => {
    const owner = await registerUser("lin-filter-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);
    await createDna(owner, ideaId);

    const analysisOnly = await api<{ data: { nodes: GraphNode[]; edges: GraphEdge[] } }>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/lineage?nodeType=ANALYSIS`,
    );
    expect(analysisOnly.status).toBe(200);
    expect(analysisOnly.body.data.nodes.every((n) => n.nodeType === "ANALYSIS")).toBe(true);
    // Its DERIVED_FROM edge targets a filtered-out version node -> omitted.
    expect(analysisOnly.body.data.edges).toEqual([]);

    const limited = await api<{ data: { nodes: GraphNode[]; truncated: boolean } }>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/lineage?limit=1`,
    );
    expect(limited.status).toBe(200);
    expect(limited.body.data.nodes).toHaveLength(1);
    expect(limited.body.data.truncated).toBe(true);

    expect((await api(owner.jar, "GET", `/api/projects/${projectId}/lineage?nodeType=BOGUS`)).status).toBe(422);
    expect((await api(owner.jar, "GET", `/api/projects/${projectId}/lineage?limit=0`)).status).toBe(422);
  });

  it("finds the directed path between analysis and idea version and returns found:false for the reverse", async () => {
    const owner = await registerUser("lin-path-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);
    await createDna(owner, ideaId);

    const graph = await api<{ data: { nodes: GraphNode[] } }>(owner.jar, "GET", `/api/projects/${projectId}/lineage`);
    const analysisNode = graph.body.data.nodes.find((n) => n.nodeType === "ANALYSIS")!;
    const versionNode = graph.body.data.nodes.find((n) => n.nodeType === "RAW_IDEA")!;

    const forward = await api<{ data: { nodes: GraphNode[]; edges: GraphEdge[]; found: boolean } }>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/lineage/path?from=${analysisNode.id}&to=${versionNode.id}`,
    );
    expect(forward.status).toBe(200);
    expect(forward.body.data.found).toBe(true);
    expect(forward.body.data.nodes.map((n) => n.id)).toEqual([analysisNode.id, versionNode.id]);
    expect(forward.body.data.edges).toHaveLength(1);

    const reverse = await api<{ data: { found: boolean; nodes: GraphNode[] } }>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/lineage/path?from=${versionNode.id}&to=${analysisNode.id}`,
    );
    expect(reverse.status).toBe(200);
    expect(reverse.body.data.found).toBe(false);
    expect(reverse.body.data.nodes).toEqual([]);

    expect((await api(owner.jar, "GET", `/api/projects/${projectId}/lineage/path?from=${analysisNode.id}&to=not-a-uuid`)).status).toBe(422);
  });

  it("enforces authorization: non-members get 404, viewers can read, unauthenticated 401, other project's nodes 404", async () => {
    const owner = await registerUser("lin-role-owner");
    const viewer = await registerUser("lin-role-viewer");
    const outsider = await registerUser("lin-role-outsider");
    const projectId = await createProject(owner);
    await api(owner.jar, "POST", `/api/projects/${projectId}/members`, { userId: viewer.id, role: "viewer" });
    const ideaId = await createIdea(owner, projectId);
    await createDna(owner, ideaId);

    const graph = await api<{ data: { nodes: GraphNode[] } }>(owner.jar, "GET", `/api/projects/${projectId}/lineage`);
    const nodeId = graph.body.data.nodes[0]!.id;

    expect((await api(viewer.jar, "GET", `/api/projects/${projectId}/lineage`)).status).toBe(200);
    expect((await api(outsider.jar, "GET", `/api/projects/${projectId}/lineage`)).status).toBe(404);
    expect((await api(outsider.jar, "GET", `/api/projects/${projectId}/lineage/path?from=${nodeId}&to=${nodeId}`)).status).toBe(404);
    expect((await api(null, "GET", `/api/projects/${projectId}/lineage`)).status).toBe(401);

    // A node from another project is not reachable through this project's path endpoint.
    const otherProject = await createProject(outsider, "Other");
    const otherIdea = await createIdea(outsider, otherProject);
    await createDna(outsider, otherIdea);
    const otherGraph = await api<{ data: { nodes: GraphNode[] } }>(outsider.jar, "GET", `/api/projects/${otherProject}/lineage`);
    const otherNode = otherGraph.body.data.nodes[0]!.id;
    expect(
      (await api(owner.jar, "GET", `/api/projects/${projectId}/lineage/path?from=${nodeId}&to=${otherNode}`)).status,
    ).toBe(404);
  });
});
