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
 * End-to-end API tests for Phase 3B: ideas, idea version history, references,
 * extracted elements, plus the migration 0012 integrity rules.
 *
 * Prerequisites: `pnpm db:start` and `pnpm build`.
 */

const REQUIRE_DB = process.env.KARSAVENA_REQUIRE_DB === "1";

await requireApiPrerequisites();
const available = await apiAvailable();
const describeApi = REQUIRE_DB ? describe : describe.skipIf(!available);

interface IdeaBody {
  id: string;
  projectId: string;
  createdBy: string | null;
  title: string;
  rawIdea: string;
  problemDescription: string | null;
  targetUsers: string | null;
  status: string;
  currentVersion: number;
}

interface VersionBody {
  id: string;
  ideaId: string;
  versionNumber: number;
  title: string;
  rawIdea: string;
  createdBy: string | null;
  changeSummary: string | null;
  createdAt: string;
}

interface ReferenceBody {
  id: string;
  projectId: string;
  ideaId: string | null;
  createdBy: string | null;
  title: string;
  sourceType: string;
  sourceUrl: string | null;
  author: string | null;
  publication: string | null;
  publishedAt: string | null;
  status: string;
  origin: string;
  approvedBy: string | null;
  approvedAt: string | null;
}

interface ElementBody {
  id: string;
  referenceId: string;
  projectId: string;
  label: string;
  elementType: string;
  content: string;
  rationale: string | null;
  createdBy: string | null;
}

describeApi("Phase 3B API end-to-end (ideas, versions, references, elements)", () => {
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

  async function createIdea(owner: TestUser, projectId: string, overrides: Record<string, unknown> = {}) {
    const result = await api<{ data: IdeaBody }>(owner.jar, "POST", `/api/projects/${projectId}/ideas`, {
      title: "Original idea",
      rawIdea: "A raw description of the idea",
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

  describe("ideas", () => {
    it("creates an idea, sets owner fields from the session, and creates version 1 via trigger", async () => {
      const owner = await registerUser("idea-owner");
      const projectId = await createProject(owner, "Ideas Project");

      const created = await api<{ data: IdeaBody }>(owner.jar, "POST", `/api/projects/${projectId}/ideas`, {
        title: "Solar backpack",
        rawIdea: "A backpack with solar panels for charging devices",
        problemDescription: "Devices run out of battery outdoors",
        targetUsers: "Hikers",
      });
      expect(created.status).toBe(201);
      expect(created.body.data.projectId).toBe(projectId);
      expect(created.body.data.createdBy).toBe(owner.id);
      expect(created.body.data.status).toBe("draft");
      expect(created.body.data.currentVersion).toBe(1);

      const versions = await api<{ data: VersionBody[] }>(
        owner.jar,
        "GET",
        `/api/ideas/${created.body.data.id}/versions`,
      );
      expect(versions.status).toBe(200);
      expect(versions.body.data).toHaveLength(1);
      expect(versions.body.data[0]?.versionNumber).toBe(1);
      expect(versions.body.data[0]?.title).toBe("Solar backpack");
    });

    it("rejects client-controlled server fields and invalid input", async () => {
      const owner = await registerUser("idea-invalid");
      const projectId = await createProject(owner, "Invalid Project");

      // Mass assignment attempts are rejected by the strict schema.
      for (const extra of [
        { projectId: "00000000-0000-4000-8000-000000000000" },
        { createdBy: owner.id },
        { currentVersion: 5 },
        { analysis: { summary: "forged" } },
        { status: "archived" },
      ]) {
        const result = await api(owner.jar, "POST", `/api/projects/${projectId}/ideas`, {
          title: "T",
          rawIdea: "R",
          ...extra,
        });
        expect(result.status).toBe(422);
      }

      expect(
        (await api(owner.jar, "POST", `/api/projects/${projectId}/ideas`, { title: "", rawIdea: "R" })).status,
      ).toBe(422);
      expect(
        (await api(owner.jar, "POST", `/api/projects/${projectId}/ideas`, { title: "T", rawIdea: "" })).status,
      ).toBe(422);
      expect((await api(owner.jar, "GET", "/api/ideas/not-a-uuid")).status).toBe(422);
    });

    it("lists project ideas with pagination, status filter, and allowlisted sorting", async () => {
      const owner = await registerUser("idea-list");
      const projectId = await createProject(owner, "List Project");

      for (const [title, status] of [
        ["Beta", "active"],
        ["Alpha", "draft"],
        ["Gamma", "draft"],
      ] as const) {
        await createIdea(owner, projectId, { title, status });
      }

      const page1 = await api<{ data: IdeaBody[]; meta: { total: number; totalPages: number } }>(
        owner.jar,
        "GET",
        `/api/projects/${projectId}/ideas?page=1&pageSize=2&sort=title&order=asc`,
      );
      expect(page1.status).toBe(200);
      expect(page1.body.data.map((i) => i.title)).toEqual(["Alpha", "Beta"]);
      expect(page1.body.meta).toMatchObject({ total: 3, totalPages: 2 });

      const page2 = await api<{ data: IdeaBody[] }>(
        owner.jar,
        "GET",
        `/api/projects/${projectId}/ideas?page=2&pageSize=2&sort=title&order=asc`,
      );
      expect(page2.body.data.map((i) => i.title)).toEqual(["Gamma"]);

      const drafts = await api<{ data: IdeaBody[] }>(
        owner.jar,
        "GET",
        `/api/projects/${projectId}/ideas?status=draft`,
      );
      expect(drafts.body.data.map((i) => i.title).sort()).toEqual(["Alpha", "Gamma"]);

      // Sorting is restricted to the allowlist.
      expect((await api(owner.jar, "GET", `/api/projects/${projectId}/ideas?sort=raw_idea`)).status).toBe(422);
      expect((await api(owner.jar, "GET", `/api/projects/${projectId}/ideas?pageSize=101`)).status).toBe(422);
    });

    it("retrieves, updates, archives and deletes an idea", async () => {
      const owner = await registerUser("idea-crud");
      const projectId = await createProject(owner, "CRUD Project");
      const idea = await createIdea(owner, projectId);

      const fetched = await api<{ data: IdeaBody }>(owner.jar, "GET", `/api/ideas/${idea.id}`);
      expect(fetched.status).toBe(200);
      expect(fetched.body.data.id).toBe(idea.id);

      const updated = await api<{ data: IdeaBody }>(owner.jar, "PATCH", `/api/ideas/${idea.id}`, {
        title: "Updated title",
        targetUsers: "Students",
      });
      expect(updated.status).toBe(200);
      expect(updated.body.data.title).toBe("Updated title");
      expect(updated.body.data.targetUsers).toBe("Students");

      const archived = await api<{ data: IdeaBody }>(owner.jar, "PATCH", `/api/ideas/${idea.id}`, {
        status: "archived",
      });
      expect(archived.status).toBe(200);
      expect(archived.body.data.status).toBe("archived");

      expect((await api(owner.jar, "DELETE", `/api/ideas/${idea.id}`)).status).toBe(204);
      expect((await api(owner.jar, "GET", `/api/ideas/${idea.id}`)).status).toBe(404);
    });

    it("enforces project roles and cross-project isolation on ideas", async () => {
      const owner = await registerUser("idea-iso-owner");
      const editor = await registerUser("idea-iso-editor");
      const viewer = await registerUser("idea-iso-viewer");
      const outsider = await registerUser("idea-iso-outsider");

      const projectId = await createProject(owner, "Iso Project");
      await addMember(owner, projectId, editor.id, "editor");
      await addMember(owner, projectId, viewer.id, "viewer");

      // Editor can create; viewer cannot.
      const editorIdea = await createIdea(editor, projectId, { title: "Editor idea" });
      const viewerCreate = await api(viewer.jar, "POST", `/api/projects/${projectId}/ideas`, {
        title: "Viewer idea",
        rawIdea: "nope",
      });
      expect(viewerCreate.status).toBe(403);

      // Viewer can read and list; outsider cannot.
      expect((await api(viewer.jar, "GET", `/api/ideas/${editorIdea.id}`)).status).toBe(200);
      expect((await api(outsider.jar, "GET", `/api/ideas/${editorIdea.id}`)).status).toBe(404);
      expect((await api(outsider.jar, "GET", `/api/projects/${projectId}/ideas`)).status).toBe(404);
      expect(
        (await api(outsider.jar, "POST", `/api/projects/${projectId}/ideas`, { title: "X", rawIdea: "Y" })).status,
      ).toBe(404);

      // Viewer cannot update/delete; outsider cannot either.
      expect((await api(viewer.jar, "PATCH", `/api/ideas/${editorIdea.id}`, { title: "x" })).status).toBe(403);
      expect((await api(viewer.jar, "DELETE", `/api/ideas/${editorIdea.id}`)).status).toBe(403);
      expect((await api(outsider.jar, "PATCH", `/api/ideas/${editorIdea.id}`, { title: "x" })).status).toBe(404);
      expect((await api(outsider.jar, "DELETE", `/api/ideas/${editorIdea.id}`)).status).toBe(404);

      // Outsider listing another project's ideas yields nothing.
      const otherProject = await createProject(outsider, "Outsider Project");
      const outsiderList = await api<{ data: IdeaBody[] }>(
        outsider.jar,
        "GET",
        `/api/projects/${otherProject}/ideas`,
      );
      expect(outsiderList.status).toBe(200);
      expect(outsiderList.body.data).toHaveLength(0);
    });
  });

  describe("idea version history", () => {
    it("creates v1, a new version only on content change, and keeps history immutable", async () => {
      const owner = await registerUser("ver-owner");
      const projectId = await createProject(owner, "Version Project");
      const idea = await createIdea(owner, projectId, { title: "V1 title", rawIdea: "raw v1" });

      const v1List = await api<{ data: VersionBody[] }>(owner.jar, "GET", `/api/ideas/${idea.id}/versions`);
      expect(v1List.body.data).toHaveLength(1);
      const v1 = v1List.body.data[0]!;
      expect(v1.versionNumber).toBe(1);
      expect(v1.createdBy).toBe(owner.id);

      // Content update -> new version.
      const afterContent = await api<{ data: IdeaBody }>(owner.jar, "PATCH", `/api/ideas/${idea.id}`, {
        rawIdea: "raw v2",
      });
      expect(afterContent.status).toBe(200);
      expect(afterContent.body.data.currentVersion).toBe(2);

      // Status-only update -> no new version.
      await api(owner.jar, "PATCH", `/api/ideas/${idea.id}`, { status: "active" });
      const list2 = await api<{ data: VersionBody[] }>(owner.jar, "GET", `/api/ideas/${idea.id}/versions`);
      expect(list2.body.data.map((v) => v.versionNumber)).toEqual([2, 1]);

      // Historical v1 is unchanged.
      const v1Again = await api<{ data: VersionBody }>(
        owner.jar,
        "GET",
        `/api/ideas/${idea.id}/versions/${v1.id}`,
      );
      expect(v1Again.status).toBe(200);
      expect(v1Again.body.data.title).toBe("V1 title");
      expect(v1Again.body.data.rawIdea).toBe("raw v1");
      expect(v1Again.body.data.versionNumber).toBe(1);

      // No version was created by the status update.
      const v2 = list2.body.data[0]!;
      expect(v2.rawIdea).toBe("raw v2");
    });

    it("prevents reading versions from another idea, another project, or unauthenticated", async () => {
      const owner = await registerUser("ver-iso-owner");
      const outsider = await registerUser("ver-iso-outsider");
      const projectId = await createProject(owner, "Version Iso");
      const ideaA = await createIdea(owner, projectId, { title: "Idea A" });
      const ideaB = await createIdea(owner, projectId, { title: "Idea B" });

      const versionsA = await api<{ data: VersionBody[] }>(owner.jar, "GET", `/api/ideas/${ideaA.id}/versions`);
      const versionAId = versionsA.body.data[0]!.id;

      // A version from idea A is not readable through idea B's URL.
      const crossIdea = await api(
        owner.jar,
        "GET",
        `/api/ideas/${ideaB.id}/versions/${versionAId}`,
      );
      expect(crossIdea.status).toBe(404);

      // Outsider cannot list or read.
      expect((await api(outsider.jar, "GET", `/api/ideas/${ideaA.id}/versions`)).status).toBe(404);
      expect(
        (await api(outsider.jar, "GET", `/api/ideas/${ideaA.id}/versions/${versionAId}`)).status,
      ).toBe(404);

      // Unauthenticated is rejected.
      expect((await api(null, "GET", `/api/ideas/${ideaA.id}/versions`)).status).toBe(401);

      // No write endpoints exist for versions (immutable).
      expect((await api(owner.jar, "PATCH", `/api/ideas/${ideaA.id}/versions/${versionAId}`, { title: "x" })).status).toBe(405);
      expect((await api(owner.jar, "DELETE", `/api/ideas/${ideaA.id}/versions/${versionAId}`)).status).toBe(405);
    });

    it("enforces immutability of idea_versions at the database level", async () => {
      const owner = await registerUser("ver-immutable");
      const projectId = await createProject(owner, "Immutable Project");
      const idea = await createIdea(owner, projectId, { title: "Immutable" });

      // Even a privileged connection cannot rewrite history (trigger 0012).
      await expect(
        admin.query("update public.idea_versions set title = 'TAMPERED' where idea_id = $1", [idea.id]),
      ).rejects.toThrow(/idea_versions are immutable and cannot be modified/);
      await expect(
        admin.query("delete from public.idea_versions where idea_id = $1", [idea.id]),
      ).rejects.toThrow(/idea_versions are immutable and cannot be deleted/);

      // The idea itself can still be deleted; its versions cascade.
      const deleted = await api(owner.jar, "DELETE", `/api/ideas/${idea.id}`);
      expect(deleted.status).toBe(204);
      const remaining = await admin.query(
        "select count(*)::int as n from public.idea_versions where idea_id = $1",
        [idea.id],
      );
      expect(remaining.rows[0]?.n).toBe(0);
    });
  });

  describe("references", () => {
    it("creates a suggested reference with real source info and preserves attribution", async () => {
      const owner = await registerUser("ref-owner");
      const projectId = await createProject(owner, "Reference Project");
      const idea = await createIdea(owner, projectId);

      const created = await api<{ data: ReferenceBody }>(
        owner.jar,
        "POST",
        `/api/projects/${projectId}/references`,
        {
          title: "Solar charging study",
          sourceType: "journal_article",
          sourceUrl: "https://example.org/study",
          author: "Dr. A. Researcher",
          publication: "Journal of Renewable Energy",
          publishedAt: "2025-03-01",
          summary: "Study of wearable solar charging",
          relevanceExplanation: "Directly relevant to the idea",
          ideaId: idea.id,
        },
      );
      expect(created.status).toBe(201);
      expect(created.body.data.status).toBe("suggested");
      expect(created.body.data.origin).toBe("human");
      expect(created.body.data.approvedBy).toBeNull();
      expect(created.body.data.approvedAt).toBeNull();
      expect(created.body.data.createdBy).toBe(owner.id);
      expect(created.body.data.sourceUrl).toBe("https://example.org/study");
      expect(created.body.data.author).toBe("Dr. A. Researcher");
      expect(created.body.data.ideaId).toBe(idea.id);
    });

    it("rejects invalid URLs, missing source information, and mass assignment", async () => {
      const owner = await registerUser("ref-invalid");
      const projectId = await createProject(owner, "Invalid Reference Project");
      const path = `/api/projects/${projectId}/references`;

      // Non-http(s) URLs.
      for (const url of ["javascript:alert(1)", "ftp://example.org/x", "not-a-url"]) {
        expect(
          (await api(owner.jar, "POST", path, { title: "Bad", sourceType: "web", sourceUrl: url })).status,
        ).toBe(422);
      }

      // No source identifier at all.
      expect(
        (await api(owner.jar, "POST", path, { title: "Unsourced", sourceType: "article" })).status,
      ).toBe(422);
      expect(
        (await api(owner.jar, "POST", path, { title: "Unsourced", sourceType: "article", author: "   " })).status,
      ).toBe(422);

      // A publication-only citation is acceptable.
      expect(
        (await api(owner.jar, "POST", path, { title: "Book", sourceType: "book", publication: "Some Press" })).status,
      ).toBe(201);

      // Approval metadata and origin cannot be set by the client.
      for (const extra of [
        { status: "approved" },
        { approvedBy: owner.id, approvedAt: new Date().toISOString() },
        { origin: "ai_suggestion" },
        { projectId: "00000000-0000-4000-8000-000000000000" },
        { createdBy: owner.id },
      ]) {
        const result = await api(owner.jar, "POST", path, {
          title: "T",
          sourceType: "web",
          sourceUrl: "https://example.org",
          ...extra,
        });
        expect(result.status).toBe(422);
      }

      // Invalid date format.
      expect(
        (
          await api(owner.jar, "POST", path, {
            title: "T",
            sourceType: "web",
            sourceUrl: "https://example.org",
            publishedAt: "01/03/2025",
          })
        ).status,
      ).toBe(422);
    });

    it("requires explicit human approval and records approval metadata", async () => {
      const owner = await registerUser("ref-approve");
      const projectId = await createProject(owner, "Approval Project");
      const created = await api<{ data: ReferenceBody }>(owner.jar, "POST", `/api/projects/${projectId}/references`, {
        title: "Needs approval",
        sourceType: "web",
        sourceUrl: "https://example.org/approve",
      });
      const referenceId = created.body.data.id;

      // Editing fields does not approve.
      const edited = await api<{ data: ReferenceBody }>(owner.jar, "PATCH", `/api/references/${referenceId}`, {
        summary: "edited",
      });
      expect(edited.status).toBe(200);
      expect(edited.body.data.status).toBe("suggested");

      // Approval via the dedicated decision endpoint records the caller.
      const approved = await api<{ data: ReferenceBody }>(
        owner.jar,
        "POST",
        `/api/references/${referenceId}/decision`,
        { decision: "approve" },
      );
      expect(approved.status).toBe(200);
      expect(approved.body.data.status).toBe("approved");
      expect(approved.body.data.approvedBy).toBe(owner.id);
      expect(approved.body.data.approvedAt).not.toBeNull();

      // Rejection clears approval metadata.
      const rejected = await api<{ data: ReferenceBody }>(
        owner.jar,
        "POST",
        `/api/references/${referenceId}/decision`,
        { decision: "reject" },
      );
      expect(rejected.status).toBe(200);
      expect(rejected.body.data.status).toBe("rejected");
      expect(rejected.body.data.approvedBy).toBeNull();
      expect(rejected.body.data.approvedAt).toBeNull();

      // Invalid decision input is rejected.
      expect(
        (await api(owner.jar, "POST", `/api/references/${referenceId}/decision`, { decision: "maybe" })).status,
      ).toBe(422);
    });

    it("lists, filters, updates and deletes references with cross-project isolation", async () => {
      const owner = await registerUser("ref-crud");
      const outsider = await registerUser("ref-crud-outsider");
      const projectId = await createProject(owner, "Ref CRUD Project");
      const otherProject = await createProject(owner, "Other Ref Project");
      const idea = await createIdea(owner, projectId);

      const r1 = await api<{ data: ReferenceBody }>(owner.jar, "POST", `/api/projects/${projectId}/references`, {
        title: "First",
        sourceType: "web",
        sourceUrl: "https://example.org/1",
      });
      const r2 = await api<{ data: ReferenceBody }>(owner.jar, "POST", `/api/projects/${projectId}/references`, {
        title: "Second",
        sourceType: "web",
        sourceUrl: "https://example.org/2",
        ideaId: idea.id,
      });

      const list = await api<{ data: ReferenceBody[]; meta: { total: number } }>(
        owner.jar,
        "GET",
        `/api/projects/${projectId}/references?sort=title&order=asc`,
      );
      expect(list.status).toBe(200);
      expect(list.body.data.map((r) => r.title)).toEqual(["First", "Second"]);

      const byIdea = await api<{ data: ReferenceBody[] }>(
        owner.jar,
        "GET",
        `/api/projects/${projectId}/references?ideaId=${idea.id}`,
      );
      expect(byIdea.body.data.map((r) => r.id)).toEqual([r2.body.data.id]);

      const updated = await api<{ data: ReferenceBody }>(owner.jar, "PATCH", `/api/references/${r1.body.data.id}`, {
        title: "First (revised)",
        ideaId: idea.id,
      });
      expect(updated.status).toBe(200);
      expect(updated.body.data.title).toBe("First (revised)");
      expect(updated.body.data.ideaId).toBe(idea.id);

      // Removing the last source identifier is rejected with 422.
      expect(
        (await api(owner.jar, "PATCH", `/api/references/${r1.body.data.id}`, { sourceUrl: null })).status,
      ).toBe(422);

      // Cross-project idea link is rejected (idea belongs to projectId, not otherProject).
      const crossLink = await api(
        owner.jar,
        "POST",
        `/api/projects/${otherProject}/references`,
        { title: "Cross", sourceType: "web", sourceUrl: "https://example.org/x", ideaId: idea.id },
      );
      expect(crossLink.status).toBe(404);

      // Outsider sees nothing and cannot mutate.
      expect((await api(outsider.jar, "GET", `/api/references/${r1.body.data.id}`)).status).toBe(404);
      expect((await api(outsider.jar, "GET", `/api/projects/${projectId}/references`)).status).toBe(404);
      expect((await api(outsider.jar, "PATCH", `/api/references/${r1.body.data.id}`, { title: "x" })).status).toBe(404);
      expect((await api(outsider.jar, "DELETE", `/api/references/${r1.body.data.id}`)).status).toBe(404);

      expect((await api(owner.jar, "DELETE", `/api/references/${r1.body.data.id}`)).status).toBe(204);
      expect((await api(owner.jar, "GET", `/api/references/${r1.body.data.id}`)).status).toBe(404);
    });

    it("blocks cross-project idea linkage at the database level even with a privileged connection", async () => {
      const owner = await registerUser("ref-db-owner");
      const projectId = await createProject(owner, "Ref DB Project");
      const otherProject = await createProject(owner, "Ref DB Other");
      const idea = await createIdea(owner, projectId);

      await expect(
        admin.query(
          "insert into public.references (project_id, idea_id, title, source_type, source_url, created_by) values ($1, $2, 'Cross', 'web', 'https://example.org', $3)",
          [otherProject, idea.id, owner.id],
        ),
      ).rejects.toThrow(/reference idea is not available in this project/);
    });
  });

  describe("extracted elements", () => {
    it("creates, lists, updates and deletes elements with an intact source reference", async () => {
      const owner = await registerUser("el-owner");
      const projectId = await createProject(owner, "Elements Project");
      const reference = await api<{ data: ReferenceBody }>(
        owner.jar,
        "POST",
        `/api/projects/${projectId}/references`,
        { title: "Source", sourceType: "web", sourceUrl: "https://example.org/source" },
      );
      const referenceId = reference.body.data.id;

      const created = await api<{ data: ElementBody }>(
        owner.jar,
        "POST",
        `/api/references/${referenceId}/elements`,
        {
          label: "Core mechanism",
          elementType: "mechanism",
          content: "The study describes a flexible solar cell",
          rationale: "Could be adapted to the backpack",
        },
      );
      expect(created.status).toBe(201);
      expect(created.body.data.referenceId).toBe(referenceId);
      expect(created.body.data.projectId).toBe(projectId);
      expect(created.body.data.createdBy).toBe(owner.id);
      expect(created.body.data.elementType).toBe("mechanism");

      const elementId = created.body.data.id;

      // Default element type when omitted.
      const defaulted = await api<{ data: ElementBody }>(
        owner.jar,
        "POST",
        `/api/references/${referenceId}/elements`,
        { label: "Another", content: "content" },
      );
      expect(defaulted.status).toBe(201);
      expect(defaulted.body.data.elementType).toBe("other");

      const list = await api<{ data: ElementBody[]; meta: { total: number } }>(
        owner.jar,
        "GET",
        `/api/references/${referenceId}/elements`,
      );
      expect(list.status).toBe(200);
      expect(list.body.meta.total).toBe(2);

      const filtered = await api<{ data: ElementBody[] }>(
        owner.jar,
        "GET",
        `/api/references/${referenceId}/elements?elementType=mechanism`,
      );
      expect(filtered.body.data.map((e) => e.id)).toEqual([elementId]);

      const fetched = await api<{ data: ElementBody }>(owner.jar, "GET", `/api/elements/${elementId}`);
      expect(fetched.status).toBe(200);
      expect(fetched.body.data.label).toBe("Core mechanism");

      const updated = await api<{ data: ElementBody }>(owner.jar, "PATCH", `/api/elements/${elementId}`, {
        label: "Refined mechanism",
        rationale: null,
      });
      expect(updated.status).toBe(200);
      expect(updated.body.data.label).toBe("Refined mechanism");
      expect(updated.body.data.rationale).toBeNull();

      // Mass assignment attempts are rejected.
      for (const extra of [
        { referenceId: crypto.randomUUID() },
        { projectId: crypto.randomUUID() },
        { createdBy: crypto.randomUUID() },
        { origin: "ai_suggestion" },
      ]) {
        expect(
          (await api(owner.jar, "POST", `/api/references/${referenceId}/elements`, {
            label: "X",
            content: "Y",
            ...extra,
          })).status,
        ).toBe(422);
      }

      expect((await api(owner.jar, "DELETE", `/api/elements/${elementId}`)).status).toBe(204);
      expect((await api(owner.jar, "GET", `/api/elements/${elementId}`)).status).toBe(404);

      // Deleting the reference cascades to its remaining elements.
      await api(owner.jar, "DELETE", `/api/references/${referenceId}`);
      const remaining = await admin.query(
        "select count(*)::int as n from public.extracted_elements where reference_id = $1",
        [referenceId],
      );
      expect(remaining.rows[0]?.n).toBe(0);
    });

    it("rejects missing references and unauthorized access", async () => {
      const owner = await registerUser("el-iso-owner");
      const outsider = await registerUser("el-iso-outsider");
      const viewer = await registerUser("el-iso-viewer");
      const projectId = await createProject(owner, "Element Iso");
      await addMember(owner, projectId, viewer.id, "viewer");

      const reference = await api<{ data: ReferenceBody }>(
        owner.jar,
        "POST",
        `/api/projects/${projectId}/references`,
        { title: "Source", sourceType: "web", sourceUrl: "https://example.org/source" },
      );
      const referenceId = reference.body.data.id;

      // Missing reference -> 404.
      const missing = crypto.randomUUID();
      expect((await api(owner.jar, "GET", `/api/references/${missing}/elements`)).status).toBe(404);
      expect(
        (await api(owner.jar, "POST", `/api/references/${missing}/elements`, { label: "L", content: "C" })).status,
      ).toBe(404);

      // Viewer can read but not create.
      const element = await api<{ data: ElementBody }>(
        owner.jar,
        "POST",
        `/api/references/${referenceId}/elements`,
        { label: "L", content: "C" },
      );
      expect((await api(viewer.jar, "GET", `/api/references/${referenceId}/elements`)).status).toBe(200);
      expect(
        (await api(viewer.jar, "POST", `/api/references/${referenceId}/elements`, { label: "L", content: "C" })).status,
      ).toBe(403);
      expect((await api(viewer.jar, "PATCH", `/api/elements/${element.body.data.id}`, { label: "x" })).status).toBe(403);
      expect((await api(viewer.jar, "DELETE", `/api/elements/${element.body.data.id}`)).status).toBe(403);

      // Outsider gets 404 everywhere.
      expect((await api(outsider.jar, "GET", `/api/references/${referenceId}/elements`)).status).toBe(404);
      expect(
        (await api(outsider.jar, "POST", `/api/references/${referenceId}/elements`, { label: "L", content: "C" })).status,
      ).toBe(404);
      expect((await api(outsider.jar, "GET", `/api/elements/${element.body.data.id}`)).status).toBe(404);
      expect((await api(outsider.jar, "PATCH", `/api/elements/${element.body.data.id}`, { label: "x" })).status).toBe(404);
      expect((await api(outsider.jar, "DELETE", `/api/elements/${element.body.data.id}`)).status).toBe(404);

      // Unauthenticated is rejected.
      expect((await api(null, "GET", `/api/references/${referenceId}/elements`)).status).toBe(401);
      expect((await api(null, "GET", `/api/elements/${element.body.data.id}`)).status).toBe(401);
    });

    it("blocks cross-project element linkage at the database level", async () => {
      const owner = await registerUser("el-db-owner");
      const projectId = await createProject(owner, "Element DB");
      const otherProject = await createProject(owner, "Element DB Other");
      const reference = await api<{ data: ReferenceBody }>(
        owner.jar,
        "POST",
        `/api/projects/${projectId}/references`,
        { title: "Source", sourceType: "web", sourceUrl: "https://example.org/source" },
      );

      await expect(
        admin.query(
          "insert into public.extracted_elements (reference_id, project_id, label, content, created_by) values ($1, $2, 'Cross', 'content', $3)",
          [reference.body.data.id, otherProject, owner.id],
        ),
      ).rejects.toThrow(/extracted element reference is not available in this project/);
    });
  });
});
