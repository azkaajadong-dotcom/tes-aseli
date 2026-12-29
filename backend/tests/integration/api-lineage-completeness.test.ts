import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  apiAvailable,
  cleanupUsers,
  createAdminClient,
  registerTestUser,
  requireApiPrerequisites,
  startApiServer,
  type ApiClient,
  type CookieJar,
  type TestUser,
} from "./api-harness";

/**
 * End-to-end API tests for Phase R2 — creative lineage completeness.
 *
 * Migration 0032 makes lineage eager and complete: every idea version gets a
 * RAW_IDEA node, every concept (human or AI) gets exactly one CONCEPT node
 * with a DERIVED_FROM edge (to its parent concept for branches, else the
 * idea's current version), and every decision gets a DECISION node derived
 * from its concept.
 */

const REQUIRE_DB = process.env.KARSAVENA_REQUIRE_DB === "1";

await requireApiPrerequisites();
const available = await apiAvailable();
const describeApi = REQUIRE_DB ? describe : describe.skipIf(!available);

interface NodeRow {
  id: string;
  node_type: string;
  origin: string;
  approval_status: string;
  ref_table: string | null;
  ref_id: string | null;
  label: string;
}

describeApi("Phase R2 API end-to-end — creative lineage completeness", () => {
  let client: ApiClient;
  let admin: Awaited<ReturnType<typeof createAdminClient>>;
  const createdEmails: string[] = [];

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

  async function createProject(owner: TestUser, name = "Lineage Completeness"): Promise<string> {
    const result = await api<{ data: { id: string } }>(owner.jar, "POST", "/api/projects", { name });
    expect(result.status).toBe(201);
    return result.body.data.id;
  }

  async function createIdea(owner: TestUser, projectId: string): Promise<string> {
    const result = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/ideas`, {
      title: "Solar backpack",
      rawIdea: "A backpack with solar panels for charging devices outdoors",
    });
    expect(result.status).toBe(201);
    return result.body.data.id;
  }

  async function createConcept(owner: TestUser, ideaId: string, overrides: Record<string, unknown> = {}) {
    const result = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/ideas/${ideaId}/concepts`, {
      title: "Human concept",
      description: "A concept written by a person",
      ...overrides,
    });
    expect(result.status).toBe(201);
    return result.body.data.id;
  }

  async function nodesFor(projectId: string): Promise<NodeRow[]> {
    const result = await admin.query<NodeRow>(
      "select id, node_type, origin, approval_status, ref_table, ref_id, label from public.lineage_nodes where project_id = $1 order by created_at",
      [projectId],
    );
    return result.rows;
  }

  async function edgesFor(projectId: string) {
    const result = await admin.query<{ source_node_id: string; target_node_id: string; edge_type: string; origin: string; approval_status: string }>(
      "select source_node_id, target_node_id, edge_type, origin, approval_status from public.lineage_edges where project_id = $1",
      [projectId],
    );
    return result.rows;
  }

  beforeAll(async () => {
    admin = await createAdminClient();
    client = await startApiServer({});
  }, 60000);

  afterAll(async () => {
    await client?.stop();
    if (admin) {
      await cleanupUsers(admin, createdEmails);
      await admin.end();
    }
  });

  it("creates a RAW_IDEA node eagerly for every idea version (v1 and content updates)", async () => {
    const owner = await registerUser("lc-version-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);

    let nodes = await nodesFor(projectId);
    const v1Nodes = nodes.filter((n) => n.node_type === "RAW_IDEA");
    expect(v1Nodes).toHaveLength(1);
    expect(v1Nodes[0]).toMatchObject({ origin: "human", approval_status: "approved", ref_table: "idea_versions" });
    expect(v1Nodes[0]!.label).toContain("Idea version 1");

    // A content edit creates version 2 and its node; the node points at the
    // new version only (old version node is preserved).
    const updated = await api(owner.jar, "PATCH", `/api/ideas/${ideaId}`, { rawIdea: "Updated raw idea text" });
    expect(updated.status).toBe(200);
    nodes = await nodesFor(projectId);
    const rawNodes = nodes.filter((n) => n.node_type === "RAW_IDEA");
    expect(rawNodes).toHaveLength(2);
    expect(rawNodes.some((n) => n.label.includes("Idea version 2"))).toBe(true);

    // A status-only change does not create a new version/node.
    await api(owner.jar, "PATCH", `/api/ideas/${ideaId}`, { status: "active" });
    nodes = await nodesFor(projectId);
    expect(nodes.filter((n) => n.node_type === "RAW_IDEA")).toHaveLength(2);
  });

  it("creates one CONCEPT node for a human concept with DERIVED_FROM to the idea version, and no duplicates", async () => {
    const owner = await registerUser("lc-concept-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);
    const conceptId = await createConcept(owner, ideaId, { title: "Human direction" });

    const nodes = await nodesFor(projectId);
    const conceptNodes = nodes.filter((n) => n.node_type === "CONCEPT");
    expect(conceptNodes).toHaveLength(1);
    expect(conceptNodes[0]).toMatchObject({ origin: "human", approval_status: "approved", ref_table: "concepts", ref_id: conceptId });
    expect(conceptNodes[0]!.label).toContain("Concept: Human direction");

    const versionNode = nodes.find((n) => n.node_type === "RAW_IDEA")!;
    const edges = await edgesFor(projectId);
    expect(edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source_node_id: conceptNodes[0]!.id,
          target_node_id: versionNode.id,
          edge_type: "DERIVED_FROM",
          origin: "human",
          approval_status: "approved",
        }),
      ]),
    );

    // Lineage API exposes the human concept node (not only AI ones).
    const graph = await api<{ data: { nodes: Array<{ nodeType: string; refId: string | null }>; edges: unknown[] } }>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/lineage?nodeType=CONCEPT`,
    );
    expect(graph.status).toBe(200);
    expect(graph.body.data.nodes.map((n) => n.refId)).toEqual([conceptId]);
  });

  it("branches link the child concept node to the parent concept node, and decisions produce DECISION nodes", async () => {
    const owner = await registerUser("lc-branch-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);
    const parentId = await createConcept(owner, ideaId, { title: "Parent concept" });

    // Branch to a new child concept.
    const branch = await api<{ data: { targetConceptId: string } }>(
      owner.jar,
      "POST",
      `/api/concepts/${parentId}/branches`,
      { newConcept: { title: "Child concept", description: "A variation" }, branchReason: "Explore" },
    );
    expect(branch.status).toBe(201);
    const childId = branch.body.data.targetConceptId;

    let nodes = await nodesFor(projectId);
    const parentNode = nodes.find((n) => n.node_type === "CONCEPT" && n.ref_id === parentId)!;
    const childNode = nodes.find((n) => n.node_type === "CONCEPT" && n.ref_id === childId)!;
    expect(parentNode).toBeTruthy();
    expect(childNode).toBeTruthy();
    expect(childNode.label).toContain("Concept: Child concept");

    let edges = await edgesFor(projectId);
    // The child points at the parent concept, not the idea version.
    expect(edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ source_node_id: childNode.id, target_node_id: parentNode.id, edge_type: "DERIVED_FROM" }),
      ]),
    );
    expect(edges.some((e) => e.source_node_id === childNode.id && e.target_node_id === parentNode.id)).toBe(true);

    // A human decision on the parent concept records a DECISION node.
    const decision = await api<{ data: { id: string } }>(
      owner.jar,
      "POST",
      `/api/concepts/${parentId}/decisions`,
      { title: "Adopt parent direction", rationale: "Strongest option", outcome: "selected" },
    );
    expect(decision.status).toBe(201);

    nodes = await nodesFor(projectId);
    const decisionNode = nodes.find((n) => n.node_type === "DECISION" && n.ref_id === decision.body.data.id);
    expect(decisionNode).toBeTruthy();
    expect(decisionNode).toMatchObject({ origin: "human", approval_status: "approved", ref_table: "decisions" });
    expect(decisionNode!.label).toContain("Decision: Adopt parent direction");

    edges = await edgesFor(projectId);
    expect(edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source_node_id: decisionNode!.id,
          target_node_id: parentNode.id,
          edge_type: "DERIVED_FROM",
          origin: "human",
        }),
      ]),
    );

    // Selecting the concept records another decision -> another DECISION node
    // linked to the same concept.
    const selection = await api(owner.jar, "POST", `/api/concepts/${parentId}/selection`, { reason: "Best" });
    expect(selection.status).toBe(201);

    // The lineage path endpoint can trace the decision back to the idea version.
    const graph = await api<{ data: { nodes: Array<{ id: string; nodeType: string; refId: string | null }> } }>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/lineage`,
    );
    const versionNode = graph.body.data.nodes.find((n) => n.nodeType === "RAW_IDEA")!;
    const decisionView = graph.body.data.nodes.find((n) => n.nodeType === "DECISION")!;
    const path = await api<{ data: { found: boolean; nodes: Array<{ nodeType: string }> } }>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/lineage/path?from=${decisionView.id}&to=${versionNode.id}`,
    );
    expect(path.status).toBe(200);
    expect(path.body.data.found).toBe(true);
    expect(path.body.data.nodes.map((n) => n.nodeType)).toEqual(["DECISION", "CONCEPT", "RAW_IDEA"]);
  });

  it("does not duplicate the CONCEPT node for AI-generated concepts (generation trigger owns it)", async () => {
    // Uses the generation path directly with SQL-verified counts to prove the
    // two concept lineage triggers are mutually exclusive.
    const owner = await registerUser("lc-ai-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);

    // Simulate an AI-suggested concept without a generation run (the
    // non-run branch of the lineage trigger).
    const aiConcept = await admin.query<{ id: string }>(
      "insert into public.concepts (project_id, idea_id, created_by, title, description, origin, status) values ($1, $2, $3, 'AI concept without run', 'd', 'ai_suggestion', 'draft') returning id",
      [projectId, ideaId, owner.id],
    );
    const aiId = aiConcept.rows[0]!.id;
    const nodes = await nodesFor(projectId);
    const aiNodes = nodes.filter((n) => n.node_type === "CONCEPT" && n.ref_id === aiId);
    expect(aiNodes).toHaveLength(1);
    expect(aiNodes[0]).toMatchObject({ origin: "ai_suggestion", approval_status: "pending" });

    // Lineage cleanup on concept delete removes the CONCEPT node.
    await admin.query("delete from public.concepts where id = $1", [aiId]);
    const afterDelete = await nodesFor(projectId);
    expect(afterDelete.some((n) => n.node_type === "CONCEPT" && n.ref_id === aiId)).toBe(false);
  });
});
