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
 * Phase P — consistent pagination behavior across list endpoints.
 *
 * Verifies: generous but bounded page/pageSize validation; accurate `meta`;
 * empty results; out-of-range pages return 200 with `data: []` and the
 * accurate (and filtered) total instead of a PGRST103/500 error; deep pages
 * stay within bigint range.
 */

const REQUIRE_DB = process.env.KARSAVENA_REQUIRE_DB === "1";

await requireApiPrerequisites();
const available = await apiAvailable();
const describeApi = REQUIRE_DB ? describe : describe.skipIf(!available);

interface Meta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

interface ListBody<T = Record<string, unknown>> {
  data: T[];
  meta: Meta;
}

interface ErrorBody {
  error: { code: string };
}

describeApi("Phase P — pagination boundaries", () => {
  let client: ApiClient;
  let admin: Awaited<ReturnType<typeof createAdminClient>>;
  const createdEmails: string[] = [];
  let owner: TestUser;
  let projectId: string;

  const api = <T = unknown>(jar: TestUser["jar"] | null, method: string, path: string, body?: unknown) =>
    client.api<T>(jar, method, path, body);

  beforeAll(async () => {
    admin = await createAdminClient();
    client = await startApiServer();
    owner = await registerTestUser(client, "pg-owner", createdEmails);
    const project = await api<{ data: { id: string } }>(owner.jar, "POST", "/api/projects", { name: "Pagination Project" });
    expect(project.status).toBe(201);
    projectId = project.body.data.id;
  }, 60000);

  afterAll(async () => {
    await client?.stop();
    if (admin) {
      await cleanupUsers(admin, createdEmails);
      await admin.end();
    }
  });

  it("returns predictable meta for an empty prior page, and rejects invalid page/pageSize with 422", async () => {
    // No ideas yet: page 1 is an empty list with accurate meta.
    const empty = await api<ListBody>(owner.jar, "GET", `/api/projects/${projectId}/ideas?pageSize=20`);
    expect(empty.status).toBe(200);
    expect(empty.body.data).toEqual([]);
    expect(empty.body.meta).toEqual({ page: 1, pageSize: 20, total: 0, totalPages: 0 });

    for (const qs of [
      "page=0",
      "page=-1",
      "page=1.5",
      "page=abc",
      "page=1000001",
      "pageSize=0",
      "pageSize=101",
      "pageSize=abc",
      "pageSize=1.5",
    ]) {
      const res = await api<ErrorBody>(owner.jar, "GET", `/api/projects/${projectId}/ideas?${qs}`);
      expect(res.status, qs).toBe(422);
      expect(res.body.error.code, qs).toBe("VALIDATION_ERROR");
    }
  });

  it("handles out-of-range, boundary and deep pages on ideas without errors and keeps filtered totals accurate", async () => {
    const ideas: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const res = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/ideas`, {
        title: `Paginated idea ${i}`,
        rawIdea: `Raw idea body ${i} for pagination tests`,
      });
      expect(res.status).toBe(201);
      ideas.push(res.body.data.id);
    }
    // Archive one idea so a filtered list has a different total.
    expect((await api(owner.jar, "PATCH", `/api/ideas/${ideas[2]}`, { status: "archived" })).status).toBe(200);

    const page1 = await api<ListBody>(owner.jar, "GET", `/api/projects/${projectId}/ideas?page=1&pageSize=2&order=asc`);
    expect(page1.status).toBe(200);
    expect(page1.body.data).toHaveLength(2);
    expect(page1.body.meta).toEqual({ page: 1, pageSize: 2, total: 3, totalPages: 2 });

    const page2 = await api<ListBody>(owner.jar, "GET", `/api/projects/${projectId}/ideas?page=2&pageSize=2&order=asc`);
    expect(page2.status).toBe(200);
    expect(page2.body.data).toHaveLength(1);
    expect(page2.body.meta).toEqual({ page: 2, pageSize: 2, total: 3, totalPages: 2 });

    // Out-of-range page (offset past the last row -> PostgREST PGRST103):
    // a valid empty page with the accurate total, not a 500.
    const beyond = await api<ListBody>(owner.jar, "GET", `/api/projects/${projectId}/ideas?page=5&pageSize=2`);
    expect(beyond.status).toBe(200);
    expect(beyond.body.data).toEqual([]);
    expect(beyond.body.meta).toEqual({ page: 5, pageSize: 2, total: 3, totalPages: 2 });

    // Filtered list past the end keeps the FILTERED total (filters are
    // preserved by the count-only fallback query).
    const filteredBeyond = await api<ListBody>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/ideas?status=archived&page=9&pageSize=2`,
    );
    expect(filteredBeyond.status).toBe(200);
    expect(filteredBeyond.body.data).toEqual([]);
    expect(filteredBeyond.body.meta).toEqual({ page: 9, pageSize: 2, total: 1, totalPages: 1 });

    // Deepest allowed page: valid empty page, computed offset stays in range.
    const deepest = await api<ListBody>(owner.jar, "GET", `/api/projects/${projectId}/ideas?page=1000000&pageSize=100`);
    expect(deepest.status).toBe(200);
    expect(deepest.body.data).toEqual([]);
    expect(deepest.body.meta).toEqual({ page: 1000000, pageSize: 100, total: 3, totalPages: 1 });
  }, 60000);

  it("applies the same out-of-range behavior to projects, references, activity and blueprints endpoints", async () => {
    // Projects (joined membership list; the user may have many, so just assert
    // shape and consistency between total and totalPages).
    const projectsBeyond = await api<ListBody>(owner.jar, "GET", "/api/projects?page=50&pageSize=5");
    expect(projectsBeyond.status).toBe(200);
    expect(projectsBeyond.body.data).toEqual([]);
    expect(projectsBeyond.body.meta.page).toBe(50);
    expect(projectsBeyond.body.meta.total).toBeGreaterThanOrEqual(1);

    // References: filtered + out-of-range.
    const ref = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/references`, {
      title: "Paginated reference",
      sourceType: "web",
      sourceUrl: "https://example.org/paginated",
    });
    expect(ref.status).toBe(201);
    const refsBeyond = await api<ListBody>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/references?status=suggested&page=7&pageSize=10`,
    );
    expect(refsBeyond.status).toBe(200);
    expect(refsBeyond.body.data).toEqual([]);
    expect(refsBeyond.body.meta).toEqual({ page: 7, pageSize: 10, total: 1, totalPages: 1 });

    // Activity: after project creation + idea/reference actions there are rows.
    const activity = await api<ListBody>(owner.jar, "GET", `/api/projects/${projectId}/activity?page=1&pageSize=1`);
    expect(activity.status).toBe(200);
    expect(activity.body.data).toHaveLength(1);
    const total = activity.body.meta.total;
    expect(total).toBeGreaterThanOrEqual(2);
    const activityBeyond = await api<ListBody>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/activity?page=${total + 5}&pageSize=5`,
    );
    expect(activityBeyond.status).toBe(200);
    expect(activityBeyond.body.data).toEqual([]);
    expect(activityBeyond.body.meta).toEqual({
      page: total + 5,
      pageSize: 5,
      total,
      totalPages: Math.ceil(total / 5),
    });

    // Blueprints: deterministic snapshot (no AI) then out-of-range page.
    const bp = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/blueprints`, {
      title: "Pagination blueprint",
    });
    expect(bp.status).toBe(201);
    const bpBeyond = await api<ListBody>(owner.jar, "GET", `/api/projects/${projectId}/blueprints?page=3&pageSize=1`);
    expect(bpBeyond.status).toBe(200);
    expect(bpBeyond.body.data).toEqual([]);
    expect(bpBeyond.body.meta).toEqual({ page: 3, pageSize: 1, total: 1, totalPages: 1 });

    // Comments: empty list beyond page 1.
    const commentsBeyond = await api<ListBody>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/comments?page=2&pageSize=10`,
    );
    expect(commentsBeyond.status).toBe(200);
    expect(commentsBeyond.body.data).toEqual([]);
    expect(commentsBeyond.body.meta).toEqual({ page: 2, pageSize: 10, total: 0, totalPages: 0 });
  }, 60000);

  it("handles out-of-range pages on nested resource lists (concepts, analyses, reviews)", async () => {
    const idea = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/ideas`, {
      title: "Nested pagination idea",
      rawIdea: "Idea for nested list pagination tests",
    });
    expect(idea.status).toBe(201);
    const ideaId = idea.body.data.id;

    const conceptsBeyond = await api<ListBody>(owner.jar, "GET", `/api/ideas/${ideaId}/concepts?page=4&pageSize=10`);
    expect(conceptsBeyond.status).toBe(200);
    expect(conceptsBeyond.body.data).toEqual([]);
    expect(conceptsBeyond.body.meta).toEqual({ page: 4, pageSize: 10, total: 0, totalPages: 0 });

    const analysesBeyond = await api<ListBody>(owner.jar, "GET", `/api/ideas/${ideaId}/analysis?page=3&pageSize=10`);
    expect(analysesBeyond.status).toBe(200);
    expect(analysesBeyond.body.data).toEqual([]);
    expect(analysesBeyond.body.meta).toEqual({ page: 3, pageSize: 10, total: 0, totalPages: 0 });

    // A second concept page past the end after creating one concept.
    const concept = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/ideas/${ideaId}/concepts`, {
      title: "Concept A",
      description: "Concept description",
    });
    expect(concept.status).toBe(201);
    const conceptsPage2 = await api<ListBody>(owner.jar, "GET", `/api/ideas/${ideaId}/concepts?page=2&pageSize=1`);
    expect(conceptsPage2.status).toBe(200);
    expect(conceptsPage2.body.data).toEqual([]);
    expect(conceptsPage2.body.meta).toEqual({ page: 2, pageSize: 1, total: 1, totalPages: 1 });
  }, 60000);
});

describeApi("Phase P — security headers and UI shell smoke checks", () => {
  let client: ApiClient;
  beforeAll(async () => {
    client = await startApiServer();
  }, 60000);
  afterAll(async () => {
    await client?.stop();
  });

  it("sends baseline security headers on API and page responses", async () => {
    const apiRes = await fetch(`${client.baseUrl}/api/auth/me`);
    expect(apiRes.status).toBe(401);
    expect(apiRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(apiRes.headers.get("x-frame-options")).toBe("DENY");
    expect(apiRes.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(apiRes.headers.get("content-security-policy")).toContain("default-src 'self'");
    expect(apiRes.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(apiRes.headers.get("cache-control")).toContain("no-store");

    // The login page (the only public page) renders HTML without server errors.
    const loginRes = await fetch(`${client.baseUrl}/login`);
    expect(loginRes.status).toBe(200);
    const html = await loginRes.text();
    expect(html).toContain("KARSAVENA");
    expect(loginRes.headers.get("x-frame-options")).toBe("DENY");
    // No stale powered-by header.
    expect(loginRes.headers.get("x-powered-by")).toBeNull();
  });
});
