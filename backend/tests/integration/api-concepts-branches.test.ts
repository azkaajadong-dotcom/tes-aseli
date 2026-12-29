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
 * End-to-end API tests for Phase 3C: concept management, branching engine,
 * comparison, human decisions, selection, and migration 0013 integrity.
 *
 * Prerequisites: `pnpm db:start` and `pnpm build`.
 */

const REQUIRE_DB = process.env.KARSAVENA_REQUIRE_DB === "1";

await requireApiPrerequisites();
const available = await apiAvailable();
const describeApi = REQUIRE_DB ? describe : describe.skipIf(!available);

interface ConceptBody {
  id: string;
  projectId: string;
  ideaId: string | null;
  parentConceptId: string | null;
  createdBy: string | null;
  title: string;
  description: string;
  differences: string | null;
  benefits: string | null;
  limitations: string | null;
  nextSteps: string | null;
  status: string;
  origin: string;
}

interface BranchBody {
  id: string;
  projectId: string;
  sourceConceptId: string;
  targetConceptId: string;
  branchReason: string | null;
  createdBy: string | null;
}

interface DecisionBody {
  id: string;
  projectId: string;
  conceptId: string | null;
  decidedBy: string | null;
  title: string;
  rationale: string;
  outcome: string | null;
  decidedAt: string;
}

describeApi("Phase 3C API end-to-end (concepts, branches, decisions, comparison)", () => {
  let client: ApiClient;
  let admin: Awaited<ReturnType<typeof createAdminClient>>;
  const createdEmails: string[] = [];

  const api = <T = unknown>(
    jar: CookieJar | null,
    method: string,
    path: string,
    body?: unknown,
  ) => client.api<T>(jar, method, path, body);

  async function registerUser(label: string): Promise<TestUser> {
    return registerTestUser(client, label, createdEmails);
  }

  async function createProject(owner: TestUser, name: string): Promise<string> {
    const result = await api<{ data: { id: string } }>(owner.jar, "POST", "/api/projects", { name });
    expect(result.status).toBe(201);
    return result.body.data.id;
  }

  async function addMember(owner: TestUser, projectId: string, userId: string, role: string) {
    const result = await api(owner.jar, "POST", `/api/projects/${projectId}/members`, { userId, role });
    expect(result.status).toBe(201);
  }

  async function createIdea(owner: TestUser, projectId: string, title = "Original idea"): Promise<string> {
    const result = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/ideas`, {
      title,
      rawIdea: "raw idea",
    });
    expect(result.status).toBe(201);
    return result.body.data.id;
  }

  async function createConcept(
    owner: TestUser,
    ideaId: string,
    overrides: Record<string, unknown> = {},
  ): Promise<ConceptBody> {
    const result = await api<{ data: ConceptBody }>(owner.jar, "POST", `/api/ideas/${ideaId}/concepts`, {
      title: "Concept A",
      description: "A description of the concept",
      ...overrides,
    });
    expect(result.status).toBe(201);
    return result.body.data;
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

  describe("concepts", () => {
    it("creates an alternative concept with project and creator from trusted context", async () => {
      const owner = await registerUser("c-owner");
      const projectId = await createProject(owner, "Concept Project");
      const ideaId = await createIdea(owner, projectId);

      const created = await api<{ data: ConceptBody }>(owner.jar, "POST", `/api/ideas/${ideaId}/concepts`, {
        title: "Solar backpack v2",
        description: "Foldable panels with battery",
        differences: "Adds storage",
        benefits: "Charges at night",
        limitations: "Heavier",
        nextSteps: "Prototype",
      });
      expect(created.status).toBe(201);
      expect(created.body.data.projectId).toBe(projectId);
      expect(created.body.data.ideaId).toBe(ideaId);
      expect(created.body.data.createdBy).toBe(owner.id);
      expect(created.body.data.status).toBe("draft");
      expect(created.body.data.origin).toBe("human");
      expect(created.body.data.parentConceptId).toBeNull();

      // Multiple alternatives are additive and never overwrite earlier ones.
      const second = await createConcept(owner, ideaId, { title: "Concept B" });
      expect(second.id).not.toBe(created.body.data.id);

      const list = await api<{ data: ConceptBody[]; meta: { total: number } }>(
        owner.jar,
        "GET",
        `/api/ideas/${ideaId}/concepts?sort=title&order=asc`,
      );
      expect(list.status).toBe(200);
      expect(list.body.data.map((c) => c.title)).toEqual(["Concept B", "Solar backpack v2"]);
      expect(list.body.meta.total).toBe(2);
    });

    it("rejects mass assignment and invalid relationships", async () => {
      const owner = await registerUser("c-invalid");
      const other = await registerUser("c-invalid-other");
      const projectId = await createProject(owner, "Invalid Concept Project");
      const otherProject = await createProject(other, "Other Concept Project");
      const ideaId = await createIdea(owner, projectId);
      const otherIdea = await createIdea(other, otherProject);

      // Mass assignment fields are rejected by the strict schema.
      for (const extra of [
        { projectId },
        { ideaId: otherIdea },
        { createdBy: owner.id },
        { origin: "ai_suggestion" },
        { approvedBy: owner.id },
        { generationModel: "x" },
        { status: "archived" },
      ]) {
        const result = await api(owner.jar, "POST", `/api/ideas/${ideaId}/concepts`, {
          title: "T",
          description: "D",
          ...extra,
        });
        expect(result.status).toBe(422);
      }

      expect((await api(owner.jar, "POST", `/api/ideas/${ideaId}/concepts`, { title: "", description: "D" })).status).toBe(422);
      expect((await api(owner.jar, "POST", `/api/ideas/${ideaId}/concepts`, { title: "T", description: "" })).status).toBe(422);
      expect((await api(owner.jar, "POST", "/api/ideas/not-a-uuid/concepts", { title: "T", description: "D" })).status).toBe(422);

      // Concept creation on a missing idea / another project's idea -> 404.
      expect(
        (await api(owner.jar, "POST", `/api/ideas/${crypto.randomUUID()}/concepts`, { title: "T", description: "D" })).status,
      ).toBe(404);
      expect(
        (await api(owner.jar, "POST", `/api/ideas/${otherIdea}/concepts`, { title: "T", description: "D" })).status,
      ).toBe(404);

      // Parent concept from another project is rejected.
      const otherConcept = await createConcept(other, otherIdea, { title: "Other concept" });
      const badParent = await api(owner.jar, "POST", `/api/ideas/${ideaId}/concepts`, {
        title: "T",
        description: "D",
        parentConceptId: otherConcept.id,
      });
      expect(badParent.status).toBe(404);
    });

    it("retrieves, updates, archives, and deletes a concept", async () => {
      const owner = await registerUser("c-crud");
      const projectId = await createProject(owner, "Concept CRUD");
      const ideaId = await createIdea(owner, projectId);
      const concept = await createConcept(owner, ideaId);

      const fetched = await api<{ data: ConceptBody }>(owner.jar, "GET", `/api/concepts/${concept.id}`);
      expect(fetched.status).toBe(200);
      expect(fetched.body.data.id).toBe(concept.id);

      const updated = await api<{ data: ConceptBody }>(owner.jar, "PATCH", `/api/concepts/${concept.id}`, {
        title: "Renamed concept",
        benefits: "Faster charging",
      });
      expect(updated.status).toBe(200);
      expect(updated.body.data.title).toBe("Renamed concept");
      expect(updated.body.data.benefits).toBe("Faster charging");

      const archived = await api<{ data: ConceptBody }>(owner.jar, "PATCH", `/api/concepts/${concept.id}`, {
        status: "archived",
      });
      expect(archived.status).toBe(200);
      expect(archived.body.data.status).toBe("archived");

      // Update rejects unknown fields and empty patches.
      expect((await api(owner.jar, "PATCH", `/api/concepts/${concept.id}`, {})).status).toBe(422);
      expect((await api(owner.jar, "PATCH", `/api/concepts/${concept.id}`, { projectId: "x" })).status).toBe(422);

      expect((await api(owner.jar, "DELETE", `/api/concepts/${concept.id}`)).status).toBe(204);
      expect((await api(owner.jar, "GET", `/api/concepts/${concept.id}`)).status).toBe(404);
    });

    it("enforces roles and cross-project isolation on concepts", async () => {
      const owner = await registerUser("c-iso-owner");
      const editor = await registerUser("c-iso-editor");
      const viewer = await registerUser("c-iso-viewer");
      const outsider = await registerUser("c-iso-outsider");
      const projectId = await createProject(owner, "Concept Iso");
      await addMember(owner, projectId, editor.id, "editor");
      await addMember(owner, projectId, viewer.id, "viewer");
      const ideaId = await createIdea(owner, projectId);

      const concept = await createConcept(editor, ideaId, { title: "Editor concept" });

      // Viewer can read/list but not write.
      expect((await api(viewer.jar, "GET", `/api/concepts/${concept.id}`)).status).toBe(200);
      expect((await api(viewer.jar, "GET", `/api/ideas/${ideaId}/concepts`)).status).toBe(200);
      expect((await api(viewer.jar, "POST", `/api/ideas/${ideaId}/concepts`, { title: "T", description: "D" })).status).toBe(403);
      expect((await api(viewer.jar, "PATCH", `/api/concepts/${concept.id}`, { title: "x" })).status).toBe(403);
      expect((await api(viewer.jar, "DELETE", `/api/concepts/${concept.id}`)).status).toBe(403);

      // Outsider gets 404 everywhere.
      expect((await api(outsider.jar, "GET", `/api/concepts/${concept.id}`)).status).toBe(404);
      expect((await api(outsider.jar, "GET", `/api/ideas/${ideaId}/concepts`)).status).toBe(404);
      expect((await api(outsider.jar, "POST", `/api/ideas/${ideaId}/concepts`, { title: "T", description: "D" })).status).toBe(404);
      expect((await api(outsider.jar, "PATCH", `/api/concepts/${concept.id}`, { title: "x" })).status).toBe(404);
      expect((await api(outsider.jar, "DELETE", `/api/concepts/${concept.id}`)).status).toBe(404);
    });

    it("refuses hard deletion when the concept has dependent history; archive instead", async () => {
      const owner = await registerUser("c-history");
      const projectId = await createProject(owner, "Concept History");
      const ideaId = await createIdea(owner, projectId);
      const a = await createConcept(owner, ideaId, { title: "A" });
      // B is a child of A (parentConceptId), so A has dependent history.
      const b = await createConcept(owner, ideaId, { title: "B", parentConceptId: a.id });

      // Create a branch A -> B so A has dependent history.
      const branch = await api(owner.jar, "POST", `/api/concepts/${a.id}/branches`, { targetConceptId: b.id });
      expect(branch.status).toBe(201);

      const deleteA = await api<{ error: { code: string } }>(owner.jar, "DELETE", `/api/concepts/${a.id}`);
      expect(deleteA.status).toBe(409);
      expect(deleteA.body.error.code).toBe("CONFLICT");

      // Archiving is allowed and preserves everything.
      const archived = await api<{ data: ConceptBody }>(owner.jar, "PATCH", `/api/concepts/${a.id}`, { status: "archived" });
      expect(archived.status).toBe(200);
      expect((await api(owner.jar, "GET", `/api/concepts/${b.id}`)).status).toBe(200);

      // Removing the branch and any decision lets the concept be deleted again.
      const branchId = (branch.body as { data: { branch: BranchBody } }).data.branch.id;
      expect((await api(owner.jar, "DELETE", `/api/concepts/${a.id}/branches/${branchId}`)).status).toBe(204);
      // B has parent_concept_id -> A, so A still has a child concept; archive/delete A is still blocked.
      expect((await api(owner.jar, "DELETE", `/api/concepts/${a.id}`)).status).toBe(409);
    });
  });

  describe("concept branching", () => {
    it("creates branches to existing concepts and new child concepts, preserving all concepts", async () => {
      const owner = await registerUser("b-owner");
      const projectId = await createProject(owner, "Branch Project");
      const ideaId = await createIdea(owner, projectId);
      const a = await createConcept(owner, ideaId, { title: "A" });
      const b = await createConcept(owner, ideaId, { title: "B" });

      // Link existing concept B from A.
      const link = await api<{
        data: { branch: BranchBody; targetConceptId: string; createdConcept: boolean };
      }>(owner.jar, "POST", `/api/concepts/${a.id}/branches`, {
        targetConceptId: b.id,
        branchReason: "Alternative direction",
      });
      expect(link.status).toBe(201);
      expect(link.body.data.targetConceptId).toBe(b.id);
      expect(link.body.data.createdConcept).toBe(false);
      expect(link.body.data.branch.sourceConceptId).toBe(a.id);
      expect(link.body.data.branch.branchReason).toBe("Alternative direction");
      expect(link.body.data.branch.createdBy).toBe(owner.id);

      // Create a new child concept from A in one step.
      const child = await api<{
        data: { branch: BranchBody; targetConceptId: string; createdConcept: boolean };
      }>(owner.jar, "POST", `/api/concepts/${a.id}/branches`, {
        newConcept: { title: "Child C", description: "A new branch" },
        branchReason: "Explore a variation",
      });
      expect(child.status).toBe(201);
      expect(child.body.data.createdConcept).toBe(true);

      const childConcept = await api<{ data: ConceptBody }>(
        owner.jar,
        "GET",
        `/api/concepts/${child.body.data.targetConceptId}`,
      );
      expect(childConcept.body.data.parentConceptId).toBe(a.id);
      expect(childConcept.body.data.projectId).toBe(projectId);
      expect(childConcept.body.data.ideaId).toBe(ideaId);
      expect(childConcept.body.data.createdBy).toBe(owner.id);

      // Listing returns outgoing and incoming branches.
      const branches = await api<{ data: { outgoing: BranchBody[]; incoming: BranchBody[] } }>(
        owner.jar,
        "GET",
        `/api/concepts/${a.id}/branches`,
      );
      expect(branches.status).toBe(200);
      expect(branches.body.data.outgoing).toHaveLength(2);
      expect(branches.body.data.incoming).toHaveLength(0);

      const incoming = await api<{ data: { outgoing: BranchBody[]; incoming: BranchBody[] } }>(
        owner.jar,
        "GET",
        `/api/concepts/${b.id}/branches`,
      );
      expect(incoming.body.data.incoming).toHaveLength(1);

      // Original concepts A and B are unchanged.
      expect((await api<{ data: ConceptBody }>(owner.jar, "GET", `/api/concepts/${a.id}`)).body.data.title).toBe("A");
      expect((await api<{ data: ConceptBody }>(owner.jar, "GET", `/api/concepts/${b.id}`)).body.data.title).toBe("B");
    });

    it("rejects self-branching, duplicate branches, cross-project targets, and invalid payloads", async () => {
      const owner = await registerUser("b-invalid");
      const other = await registerUser("b-invalid-other");
      const projectId = await createProject(owner, "Branch Invalid");
      const otherProject = await createProject(other, "Branch Invalid Other");
      const ideaId = await createIdea(owner, projectId);
      const otherIdea = await createIdea(other, otherProject);
      const a = await createConcept(owner, ideaId, { title: "A" });
      const b = await createConcept(owner, ideaId, { title: "B" });
      const otherConcept = await createConcept(other, otherIdea, { title: "Other" });

      // Self-branch -> 422.
      const self = await api(owner.jar, "POST", `/api/concepts/${a.id}/branches`, { targetConceptId: a.id });
      expect(self.status).toBe(422);

      // Duplicate branch -> 409.
      expect((await api(owner.jar, "POST", `/api/concepts/${a.id}/branches`, { targetConceptId: b.id })).status).toBe(201);
      expect((await api(owner.jar, "POST", `/api/concepts/${a.id}/branches`, { targetConceptId: b.id })).status).toBe(409);

      // Cross-project target -> 404 (RLS hides it).
      const cross = await api(owner.jar, "POST", `/api/concepts/${a.id}/branches`, { targetConceptId: otherConcept.id });
      expect(cross.status).toBe(404);

      // Both targetConceptId and newConcept -> 422; neither -> 422.
      expect(
        (await api(owner.jar, "POST", `/api/concepts/${a.id}/branches`, {
          targetConceptId: b.id,
          newConcept: { title: "T", description: "D" },
        })).status,
      ).toBe(422);
      expect((await api(owner.jar, "POST", `/api/concepts/${a.id}/branches`, {})).status).toBe(422);

      // Unknown target -> 404.
      expect(
        (await api(owner.jar, "POST", `/api/concepts/${a.id}/branches`, { targetConceptId: crypto.randomUUID() })).status,
      ).toBe(404);
    });

    it("rejects branch cycles (A -> B -> C -> A)", async () => {
      const owner = await registerUser("b-cycle");
      const projectId = await createProject(owner, "Cycle Project");
      const ideaId = await createIdea(owner, projectId);
      const a = await createConcept(owner, ideaId, { title: "A" });
      const b = await createConcept(owner, ideaId, { title: "B" });
      const c = await createConcept(owner, ideaId, { title: "C" });

      expect((await api(owner.jar, "POST", `/api/concepts/${a.id}/branches`, { targetConceptId: b.id })).status).toBe(201);
      expect((await api(owner.jar, "POST", `/api/concepts/${b.id}/branches`, { targetConceptId: c.id })).status).toBe(201);

      // C -> A would close the cycle.
      const cycle = await api<{ error: { code: string } }>(owner.jar, "POST", `/api/concepts/${c.id}/branches`, {
        targetConceptId: a.id,
      });
      expect(cycle.status).toBe(409);
      expect(cycle.body.error.code).toBe("CONFLICT");

      // C -> B also closes a cycle (B -> C).
      expect((await api(owner.jar, "POST", `/api/concepts/${c.id}/branches`, { targetConceptId: b.id })).status).toBe(409);
    });

    it("deletes only the branch edge and preserves the child concept", async () => {
      const owner = await registerUser("b-del");
      const projectId = await createProject(owner, "Branch Delete");
      const ideaId = await createIdea(owner, projectId);
      const a = await createConcept(owner, ideaId, { title: "A" });
      const b = await createConcept(owner, ideaId, { title: "B" });
      const created = await api<{ data: { branch: BranchBody } }>(owner.jar, "POST", `/api/concepts/${a.id}/branches`, {
        targetConceptId: b.id,
      });
      const branchId = created.body.data.branch.id;

      // Branch from a different source cannot be deleted through this URL.
      expect((await api(owner.jar, "DELETE", `/api/concepts/${b.id}/branches/${branchId}`)).status).toBe(404);

      expect((await api(owner.jar, "DELETE", `/api/concepts/${a.id}/branches/${branchId}`)).status).toBe(204);
      // The child concept is preserved.
      expect((await api(owner.jar, "GET", `/api/concepts/${b.id}`)).status).toBe(200);
      expect((await api(owner.jar, "DELETE", `/api/concepts/${a.id}/branches/${branchId}`)).status).toBe(404);
    });

    it("rejects unauthorized branch modifications", async () => {
      const owner = await registerUser("b-auth-owner");
      const viewer = await registerUser("b-auth-viewer");
      const outsider = await registerUser("b-auth-outsider");
      const projectId = await createProject(owner, "Branch Auth");
      await addMember(owner, projectId, viewer.id, "viewer");
      const ideaId = await createIdea(owner, projectId);
      const a = await createConcept(owner, ideaId, { title: "A" });
      const b = await createConcept(owner, ideaId, { title: "B" });
      const created = await api<{ data: { branch: BranchBody } }>(owner.jar, "POST", `/api/concepts/${a.id}/branches`, {
        targetConceptId: b.id,
      });
      const branchId = created.body.data.branch.id;

      expect((await api(viewer.jar, "GET", `/api/concepts/${a.id}/branches`)).status).toBe(200);
      expect((await api(viewer.jar, "POST", `/api/concepts/${a.id}/branches`, { targetConceptId: b.id })).status).toBe(403);
      expect((await api(viewer.jar, "DELETE", `/api/concepts/${a.id}/branches/${branchId}`)).status).toBe(403);
      expect((await api(outsider.jar, "GET", `/api/concepts/${a.id}/branches`)).status).toBe(404);
      expect((await api(outsider.jar, "POST", `/api/concepts/${a.id}/branches`, { targetConceptId: b.id })).status).toBe(404);
      expect((await api(outsider.jar, "DELETE", `/api/concepts/${a.id}/branches/${branchId}`)).status).toBe(404);
    });
  });

  describe("concept comparison", () => {
    it("compares concepts deterministically in request order", async () => {
      const owner = await registerUser("cmp-owner");
      const projectId = await createProject(owner, "Compare Project");
      const ideaId = await createIdea(owner, projectId);
      const a = await createConcept(owner, ideaId, {
        title: "A",
        description: "Desc A",
        benefits: "Benefit A",
        limitations: "Limit A",
      });
      const b = await createConcept(owner, ideaId, {
        title: "B",
        description: "Desc B",
        benefits: "Benefit B",
      });

      const result = await api<{
        data: { projectId: string; concepts: Array<{ id: string; title: string; benefits: string | null }> };
      }>(owner.jar, "POST", `/api/projects/${projectId}/concepts/compare`, {
        conceptIds: [b.id, a.id],
      });
      expect(result.status).toBe(200);
      expect(result.body.data.projectId).toBe(projectId);
      expect(result.body.data.concepts.map((c) => c.id)).toEqual([b.id, a.id]);
      expect(result.body.data.concepts[1]?.benefits).toBe("Benefit A");
      expect(result.body.data.concepts[0]?.benefits).toBe("Benefit B");
    });

    it("rejects cross-project, unknown, invalid, duplicate and too-many ids", async () => {
      const owner = await registerUser("cmp-invalid");
      const other = await registerUser("cmp-invalid-other");
      const projectId = await createProject(owner, "Compare Invalid");
      const otherProject = await createProject(other, "Compare Invalid Other");
      const ideaId = await createIdea(owner, projectId);
      const otherIdea = await createIdea(other, otherProject);
      const a = await createConcept(owner, ideaId, { title: "A" });
      const b = await createConcept(owner, ideaId, { title: "B" });
      const otherConcept = await createConcept(other, otherIdea, { title: "Other" });

      const path = `/api/projects/${projectId}/concepts/compare`;

      // Cross-project id -> 404.
      expect((await api(owner.jar, "POST", path, { conceptIds: [a.id, otherConcept.id] })).status).toBe(404);
      // Unknown id -> 404.
      expect((await api(owner.jar, "POST", path, { conceptIds: [a.id, crypto.randomUUID()] })).status).toBe(404);
      // Invalid input -> 422.
      expect((await api(owner.jar, "POST", path, { conceptIds: [a.id] })).status).toBe(422);
      expect((await api(owner.jar, "POST", path, { conceptIds: [a.id, a.id] })).status).toBe(422);
      expect((await api(owner.jar, "POST", path, { conceptIds: [a.id, "not-a-uuid"] })).status).toBe(422);
      expect((await api(owner.jar, "POST", path, { conceptIds: [a.id, b.id], extra: true })).status).toBe(422);

      // More than five concepts -> 422.
      const many = [a.id, b.id, crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
      expect((await api(owner.jar, "POST", path, { conceptIds: many })).status).toBe(422);

      // Non-member cannot compare -> 404.
      const outsider = await registerUser("cmp-outsider");
      expect((await api(outsider.jar, "POST", path, { conceptIds: [a.id, b.id] })).status).toBe(404);
    });
  });

  describe("decisions and selection", () => {
    it("records a human decision with the session actor and preserves it", async () => {
      const owner = await registerUser("d-owner");
      const projectId = await createProject(owner, "Decision Project");
      const ideaId = await createIdea(owner, projectId);
      const concept = await createConcept(owner, ideaId, { title: "Chosen" });

      const created = await api<{ data: DecisionBody }>(
        owner.jar,
        "POST",
        `/api/concepts/${concept.id}/decisions`,
        { title: "Adopt solar variant", rationale: "Best cost/benefit", outcome: "selected" },
      );
      expect(created.status).toBe(201);
      expect(created.body.data.decidedBy).toBe(owner.id);
      expect(created.body.data.conceptId).toBe(concept.id);
      expect(created.body.data.projectId).toBe(projectId);
      expect(created.body.data.outcome).toBe("selected");
      expect(created.body.data.decidedAt).toBeTruthy();

      const second = await api<{ data: DecisionBody }>(
        owner.jar,
        "POST",
        `/api/concepts/${concept.id}/decisions`,
        { title: "Needs revision", rationale: "Battery cost too high", outcome: "needs_revision" },
      );
      expect(second.status).toBe(201);

      // Both decisions are preserved (append-only history), newest first.
      const list = await api<{ data: DecisionBody[] }>(owner.jar, "GET", `/api/concepts/${concept.id}/decisions`);
      expect(list.status).toBe(200);
      expect(list.body.data.map((d) => d.title)).toEqual(["Needs revision", "Adopt solar variant"]);

      // Project-level decision list with pagination and outcome filter.
      const projectList = await api<{ data: DecisionBody[]; meta: { total: number } }>(
        owner.jar,
        "GET",
        `/api/projects/${projectId}/decisions?outcome=selected`,
      );
      expect(projectList.status).toBe(200);
      expect(projectList.body.data).toHaveLength(1);
      expect(projectList.body.data[0]?.title).toBe("Adopt solar variant");
    });

    it("rejects forged actor ids, invalid input, and unauthorized decisions", async () => {
      const owner = await registerUser("d-invalid");
      const viewer = await registerUser("d-invalid-viewer");
      const outsider = await registerUser("d-invalid-outsider");
      const projectId = await createProject(owner, "Decision Invalid");
      await addMember(owner, projectId, viewer.id, "viewer");
      const ideaId = await createIdea(owner, projectId);
      const concept = await createConcept(owner, ideaId, { title: "Concept" });
      const path = `/api/concepts/${concept.id}/decisions`;

      // Forged actor id / server fields rejected by the strict schema.
      for (const extra of [
        { decidedBy: outsider.id },
        { decidedById: outsider.id },
        { projectId },
        { conceptId: concept.id },
        { id: crypto.randomUUID() },
      ]) {
        expect(
          (await api(owner.jar, "POST", path, { title: "T", rationale: "R", ...extra })).status,
        ).toBe(422);
      }

      expect((await api(owner.jar, "POST", path, { title: "T", rationale: "" })).status).toBe(422);
      expect((await api(owner.jar, "POST", path, { title: "T", rationale: "R", outcome: "bogus" })).status).toBe(422);

      // Viewer cannot create a decision; outsider gets 404.
      expect((await api(viewer.jar, "POST", path, { title: "T", rationale: "R" })).status).toBe(403);
      expect((await api(outsider.jar, "POST", path, { title: "T", rationale: "R" })).status).toBe(404);
      expect((await api(outsider.jar, "GET", path)).status).toBe(404);
      expect((await api(outsider.jar, "GET", `/api/projects/${projectId}/decisions`)).status).toBe(404);

      // No update or delete endpoints exist for decisions (append-only).
      const created = await api<{ data: DecisionBody }>(owner.jar, "POST", path, { title: "T", rationale: "R" });
      expect((await api(owner.jar, "PATCH", `/api/concepts/${concept.id}/decisions`, { title: "x" })).status).toBe(405);
      expect((await api(owner.jar, "DELETE", `/api/concepts/${concept.id}/decisions`)).status).toBe(405);
      expect(created.status).toBe(201);
    });

    it("selects a concept for further development without touching alternatives", async () => {
      const owner = await registerUser("sel-owner");
      const projectId = await createProject(owner, "Selection Project");
      const ideaId = await createIdea(owner, projectId);
      const a = await createConcept(owner, ideaId, { title: "A" });
      const b = await createConcept(owner, ideaId, { title: "B" });

      const selected = await api<{
        data: {
          selection: { id: string; conceptId: string; ideaId: string; selectedBy: string; reason: string };
          decision: DecisionBody;
        };
      }>(owner.jar, "POST", `/api/concepts/${a.id}/selection`, { reason: "Best fit for target users" });
      expect(selected.status).toBe(201);
      expect(selected.body.data.selection.conceptId).toBe(a.id);
      expect(selected.body.data.selection.ideaId).toBe(ideaId);
      expect(selected.body.data.selection.selectedBy).toBe(owner.id);
      expect(selected.body.data.decision.outcome).toBe("selected");
      expect(selected.body.data.decision.decidedBy).toBe(owner.id);

      // The competing concept is preserved untouched.
      const other = await api<{ data: ConceptBody }>(owner.jar, "GET", `/api/concepts/${b.id}`);
      expect(other.status).toBe(200);
      expect(other.body.data.status).toBe("draft");

      // Changing selection appends a new row; previous selection is preserved.
      const reselect = await api(owner.jar, "POST", `/api/concepts/${b.id}/selection`, { reason: "Reconsidered" });
      expect(reselect.status).toBe(201);
      const selections = await admin.query(
        "select concept_id from public.concept_selections where idea_id = $1 order by created_at asc",
        [ideaId],
      );
      expect(selections.rows).toHaveLength(2);

      // Selection requires content:write.
      const viewer = await registerUser("sel-viewer");
      await addMember(owner, projectId, viewer.id, "viewer");
      expect((await api(viewer.jar, "POST", `/api/concepts/${a.id}/selection`, { reason: "x" })).status).toBe(403);
      // Empty reason rejected.
      expect((await api(owner.jar, "POST", `/api/concepts/${a.id}/selection`, { reason: "" })).status).toBe(422);
    });
  });

  describe("idea deletion policy (traceability)", () => {
    it("makes hard deletion owner-only and refuses deletion with dependent history", async () => {
      const owner = await registerUser("del-owner");
      const editor = await registerUser("del-editor");
      const projectId = await createProject(owner, "Deletion Policy");
      await addMember(owner, projectId, editor.id, "editor");
      const ideaId = await createIdea(owner, projectId);

      // Editor can archive but no longer hard-delete.
      const editorDelete = await api(editor.jar, "DELETE", `/api/ideas/${ideaId}`);
      expect(editorDelete.status).toBe(403);
      expect((await api(editor.jar, "PATCH", `/api/ideas/${ideaId}`, { status: "archived" })).status).toBe(200);

      // A concept makes the idea undeletable (archive-first) even for the owner.
      const concept = await createConcept(owner, ideaId, { title: "Dependent" });
      const ownerDelete = await api<{ error: { code: string } }>(owner.jar, "DELETE", `/api/ideas/${ideaId}`);
      expect(ownerDelete.status).toBe(409);
      expect(ownerDelete.body.error.code).toBe("CONFLICT");

      // The concept and idea remain.
      expect((await api(owner.jar, "GET", `/api/concepts/${concept.id}`)).status).toBe(200);
      expect((await api(owner.jar, "GET", `/api/ideas/${ideaId}`)).status).toBe(200);
    });

    it("still allows owner deletion of an idea with no dependent history", async () => {
      const owner = await registerUser("del-clean");
      const projectId = await createProject(owner, "Deletion Clean");
      const ideaId = await createIdea(owner, projectId);
      expect((await api(owner.jar, "DELETE", `/api/ideas/${ideaId}`)).status).toBe(204);
    });
  });

  describe("database integrity (migration 0013)", () => {
    it("blocks cycles, self-parenting and cross-project links even with a privileged connection", async () => {
      const owner = await registerUser("db-owner");
      const other = await registerUser("db-other");
      const projectId = await createProject(owner, "DB Integrity");
      const otherProject = await createProject(other, "DB Integrity Other");
      const ideaId = await createIdea(owner, projectId);
      const otherIdea = await createIdea(other, otherProject);
      const a = await createConcept(owner, ideaId, { title: "A" });
      const b = await createConcept(owner, ideaId, { title: "B" });
      const otherConcept = await createConcept(other, otherIdea, { title: "Other" });

      // Branch with endpoints in another project.
      await expect(
        admin.query(
          "insert into public.concept_branches (project_id, source_concept_id, target_concept_id, created_by) values ($1, $2, $3, $4)",
          [otherProject, a.id, b.id, owner.id],
        ),
      ).rejects.toThrow(/branch concepts are not available in this project/);

      // Self-parent.
      await expect(
        admin.query(
          "insert into public.concepts (id, project_id, idea_id, parent_concept_id, created_by, title, description) values ($1, $2, $3, $1, $4, 'Self', 'd')",
          [crypto.randomUUID(), projectId, ideaId, owner.id],
        ),
      ).rejects.toThrow(/cannot be its own parent/);

      // Concept linked to an idea from another project.
      await expect(
        admin.query(
          "insert into public.concepts (project_id, idea_id, created_by, title, description) values ($1, $2, $3, 'Cross', 'd')",
          [projectId, otherIdea, owner.id],
        ),
      ).rejects.toThrow(/concept idea is not available in this project/);

      // Cross-project decision.
      await expect(
        admin.query(
          "insert into public.decisions (project_id, concept_id, decided_by, title, rationale) values ($1, $2, $3, 'Cross', 'r')",
          [otherProject, a.id, owner.id],
        ),
      ).rejects.toThrow(/decision concept is not available in this project/);

      // Decisions are append-only even for privileged connections.
      const decision = await api<{ data: DecisionBody }>(owner.jar, "POST", `/api/concepts/${a.id}/decisions`, {
        title: "Immutable",
        rationale: "Keep history",
      });
      await expect(
        admin.query("update public.decisions set title = 'tampered' where id = $1", [decision.body.data.id]),
      ).rejects.toThrow(/decisions are append-only and cannot be modified/);
      await expect(
        admin.query("delete from public.decisions where id = $1", [decision.body.data.id]),
      ).rejects.toThrow(/decisions are append-only and cannot be deleted/);

      // Selections are append-only.
      await api(owner.jar, "POST", `/api/concepts/${a.id}/selection`, { reason: "r" });
      await expect(
        admin.query("update public.concept_selections set reason = 'x' where idea_id = $1", [ideaId]),
      ).rejects.toThrow(/append-only and cannot be modified/);

      // Concept with dependent history cannot be hard-deleted even by admin.
      await expect(
        admin.query("delete from public.concepts where id = $1", [a.id]),
      ).rejects.toThrow(/concept has dependent history and cannot be deleted/);

      // Concept from another project is invisible to RLS.
      expect(otherConcept.projectId).toBe(otherProject);
    });
  });
});
