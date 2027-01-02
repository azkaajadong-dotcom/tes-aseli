import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  apiAvailable,
  cleanupUsers,
  CookieJar,
  createAdminClient,
  registerTestUser,
  requireApiPrerequisites,
  startApiServer,
  type ApiClient,
  type TestUser,
} from "./api-harness";

/**
 * End-to-end API tests for Phase 3A (auth, profile, projects, membership).
 *
 * These run the built Next.js server (`next start`) against the local
 * Supabase stack and exercise real HTTP + cookies + RLS.
 *
 * Prerequisites: `pnpm db:start` and `pnpm build`.
 * Optional mode (default): skips when prerequisites are missing.
 * Required mode (KARSAVENA_REQUIRE_DB=1): fails when prerequisites are missing.
 */

const REQUIRE_DB = process.env.KARSAVENA_REQUIRE_DB === "1";

await requireApiPrerequisites();
const available = await apiAvailable();
const describeApi = REQUIRE_DB ? describe : describe.skipIf(!available);

describeApi("Phase 3A API end-to-end (auth, profile, projects, members)", () => {
  let client: ApiClient;
  let admin: Awaited<ReturnType<typeof createAdminClient>>;
  const createdEmails: string[] = [];
  const password = "karsavena-api-password-123";

  const api = <T = unknown>(
    jar: CookieJar | null,
    method: string,
    path: string,
    body?: unknown,
  ) => client.api<T>(jar, method, path, body);

  async function registerUser(label: string): Promise<TestUser> {
    return registerTestUser(client, label, createdEmails, password);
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

  describe("authentication", () => {
    it("registers a user, creates a profile via trigger, and returns a session", async () => {
      const jar = new CookieJar();
      const email = `reg-${crypto.randomUUID()}@example.test`;
      createdEmails.push(email);
      const result = await api<{
        data: {
          user: { id: string; email: string; emailConfirmed: boolean };
          requiresEmailConfirmation: boolean;
          sessionEstablished: boolean;
        };
      }>(jar, "POST", "/api/auth/register", {
        email,
        password,
        displayName: "Reg User",
      });
      expect(result.status).toBe(201);
      expect(result.body.data.sessionEstablished).toBe(true);
      expect(result.body.data.requiresEmailConfirmation).toBe(false);

      // No duplicate profile: exactly one row for this user, created by trigger.
      const profiles = await admin.query(
        "select count(*)::int as n from public.profiles where id = $1",
        [result.body.data.user.id],
      );
      expect(profiles.rows[0]?.n).toBe(1);

      const me = await api<{ data: { profile: { displayName: string } } }>(jar, "GET", "/api/auth/me");
      expect(me.status).toBe(200);
      expect(me.body.data.profile.displayName).toBe("Reg User");
    });

    it("answers duplicate registration uniformly (anti-enumeration) and rejects weak input with 422", async () => {
      const session = await registerUser("dup");
      const duplicate = await api<{ data: { user: unknown; requiresEmailConfirmation: boolean; sessionEstablished: boolean } }>(
        new CookieJar(),
        "POST",
        "/api/auth/register",
        { email: session.email, password },
      );
      // No 409 and no user id / createdAt: an existing email looks exactly like a new signup.
      expect(duplicate.status).toBe(201);
      expect(duplicate.body.data).toEqual({
        user: null,
        requiresEmailConfirmation: true,
        sessionEstablished: false,
      });
      // No SESSION cookie is established for the duplicate attempt (a PKCE
      // verifier cookie may exist, but no auth-token session cookie).
      const jar = new CookieJar();
      await api(jar, "POST", "/api/auth/register", { email: session.email, password });
      const sessionCookie = jar
        .header()
        .split("; ")
        .find((c) => /^sb-[^=]*-auth-token(?:\.\d+)?=/.test(c) && !c.includes("code-verifier"));
      expect(sessionCookie).toBeUndefined();

      const invalid = await api<{ error: { code: string } }>(new CookieJar(), "POST", "/api/auth/register", {
        email: "not-an-email",
        password: "short",
      });
      expect(invalid.status).toBe(422);
      expect(invalid.body.error.code).toBe("VALIDATION_ERROR");
    });

    it("logs in, verifies session with /me, and logs out", async () => {
      const session = await registerUser("login");
      const jar = new CookieJar();
      const login = await api<{ data: { user: { email: string } } }>(jar, "POST", "/api/auth/login", {
        email: session.email,
        password,
      });
      expect(login.status).toBe(200);
      expect(login.body.data.user.email).toBe(session.email);

      const me = await api(jar, "GET", "/api/auth/me");
      expect(me.status).toBe(200);

      const logout = await api(jar, "POST", "/api/auth/logout");
      expect(logout.status).toBe(204);

      const afterLogout = await api(jar, "GET", "/api/auth/me");
      expect(afterLogout.status).toBe(401);
    });

    it("treats logout without a session as a successful no-op", async () => {
      const result = await api(new CookieJar(), "POST", "/api/auth/logout");
      expect(result.status).toBe(204);
    });

    it("derives a default display name when registration omits one", async () => {
      const jar = new CookieJar();
      const email = `noname-${crypto.randomUUID()}@example.test`;
      createdEmails.push(email);
      const result = await api<{ data: { user: { id: string } } }>(jar, "POST", "/api/auth/register", {
        email,
        password,
      });
      expect(result.status).toBe(201);
      const profile = await admin.query(
        "select display_name from public.profiles where id = $1",
        [result.body.data.user.id],
      );
      expect(profile.rows[0]?.display_name).toBe(email.split("@")[0]);
    });

    it("rejects bad credentials with 401 and never reveals internal errors", async () => {
      const session = await registerUser("badlogin");
      const result = await api<{ error: { code: string; message: string } }>(
        new CookieJar(),
        "POST",
        "/api/auth/login",
        { email: session.email, password: "definitely-wrong-password" },
      );
      expect(result.status).toBe(401);
      expect(result.body.error.code).toBe("UNAUTHENTICATED");
      expect(result.body.error.message).not.toMatch(/invalid_credentials|supabase/i);
    });

    it("requires authentication for protected endpoints", async () => {
      expect((await api(null, "GET", "/api/auth/me")).status).toBe(401);
      expect((await api(null, "PATCH", "/api/auth/profile", { displayName: "x" })).status).toBe(401);
      expect((await api(null, "GET", "/api/projects")).status).toBe(401);
      expect((await api(null, "POST", "/api/projects", { name: "x" })).status).toBe(401);
    });

    it("updates only the caller's own profile", async () => {
      const session = await registerUser("profile");
      const patch = await api<{ data: { displayName: string } }>(
        session.jar,
        "PATCH",
        "/api/auth/profile",
        { displayName: "Updated Name" },
      );
      expect(patch.status).toBe(200);
      expect(patch.body.data.displayName).toBe("Updated Name");

      // Attempting to set another user's id is rejected by the strict schema.
      const attempt = await api<{ error: { code: string } }>(
        session.jar,
        "PATCH",
        "/api/auth/profile",
        { id: crypto.randomUUID(), displayName: "Hijack" },
      );
      expect(attempt.status).toBe(422);
      expect(attempt.body.error.code).toBe("VALIDATION_ERROR");
    });
  });

  describe("projects", () => {
    it("creates, lists, reads, updates, archives and deletes a project", async () => {
      const owner = await registerUser("proj-owner");
      const created = await api<{ data: { id: string; ownerId: string; role: string; status: string } }>(
        owner.jar,
        "POST",
        "/api/projects",
        { name: "My Project", description: "desc" },
      );
      expect(created.status).toBe(201);
      expect(created.body.data.ownerId).toBe(owner.id);
      expect(created.body.data.role).toBe("owner");
      expect(created.body.data.status).toBe("draft");
      const id = created.body.data.id;

      const list = await api<{ data: Array<{ id: string; role: string }>; meta: { total: number } }>(
        owner.jar,
        "GET",
        "/api/projects?sort=name&order=asc",
      );
      expect(list.status).toBe(200);
      expect(list.body.data.some((p) => p.id === id)).toBe(true);
      expect(list.body.meta.total).toBeGreaterThanOrEqual(1);

      const detail = await api<{ data: { id: string; name: string } }>(owner.jar, "GET", `/api/projects/${id}`);
      expect(detail.status).toBe(200);
      expect(detail.body.data.name).toBe("My Project");

      const updated = await api<{ data: { name: string } }>(owner.jar, "PATCH", `/api/projects/${id}`, {
        name: "Renamed",
      });
      expect(updated.status).toBe(200);
      expect(updated.body.data.name).toBe("Renamed");

      const archived = await api<{ data: { status: string } }>(owner.jar, "PATCH", `/api/projects/${id}`, {
        status: "archived",
      });
      expect(archived.status).toBe(200);
      expect(archived.body.data.status).toBe("archived");

      const deleted = await api(owner.jar, "DELETE", `/api/projects/${id}`);
      expect(deleted.status).toBe(204);

      const gone = await api(owner.jar, "GET", `/api/projects/${id}`);
      expect(gone.status).toBe(404);
    });

    it("rejects invalid query parameters and unknown fields", async () => {
      const owner = await registerUser("proj-invalid");
      expect((await api(owner.jar, "GET", "/api/projects?sort=owner_id")).status).toBe(422);
      expect((await api(owner.jar, "GET", "/api/projects?pageSize=500")).status).toBe(422);
      expect((await api(owner.jar, "POST", "/api/projects", { name: "P", owner_id: owner.id })).status).toBe(422);
      expect((await api(owner.jar, "GET", "/api/projects/not-a-uuid")).status).toBe(422);
      expect((await api(owner.jar, "GET", `/api/projects/${crypto.randomUUID()}`)).status).toBe(404);
    });

    it("supports pagination", async () => {
      const owner = await registerUser("proj-pages");
      for (let i = 0; i < 3; i += 1) {
        const r = await api(owner.jar, "POST", "/api/projects", { name: `Page ${i}` });
        expect(r.status).toBe(201);
      }
      const page1 = await api<{ data: unknown[]; meta: { page: number; pageSize: number; total: number; totalPages: number } }>(
        owner.jar,
        "GET",
        "/api/projects?page=1&pageSize=2",
      );
      expect(page1.status).toBe(200);
      expect(page1.body.data).toHaveLength(2);
      expect(page1.body.meta).toMatchObject({ page: 1, pageSize: 2, total: 3, totalPages: 2 });

      const page2 = await api<{ data: unknown[] }>(owner.jar, "GET", "/api/projects?page=2&pageSize=2");
      expect(page2.body.data).toHaveLength(1);
    });
  });

  describe("membership and authorization", () => {
    it("enforces the role hierarchy end to end", async () => {
      const owner = await registerUser("m-owner");
      const admin = await registerUser("m-admin");
      const editor = await registerUser("m-editor");
      const viewer = await registerUser("m-viewer");
      const outsider = await registerUser("m-outsider");

      const project = await api<{ data: { id: string } }>(owner.jar, "POST", "/api/projects", {
        name: "Members Project",
      });
      const pid = project.body.data.id;

      // Owner adds admin, editor, viewer.
      expect((await api(owner.jar, "POST", `/api/projects/${pid}/members`, { userId: admin.id, role: "admin" })).status).toBe(201);
      expect((await api(owner.jar, "POST", `/api/projects/${pid}/members`, { userId: editor.id, role: "editor" })).status).toBe(201);
      expect((await api(owner.jar, "POST", `/api/projects/${pid}/members`, { userId: viewer.id, role: "viewer" })).status).toBe(201);

      // Duplicate add is a conflict.
      expect((await api(owner.jar, "POST", `/api/projects/${pid}/members`, { userId: viewer.id, role: "viewer" })).status).toBe(409);
      // Non-existent user -> 404.
      expect((await api(owner.jar, "POST", `/api/projects/${pid}/members`, { userId: crypto.randomUUID(), role: "viewer" })).status).toBe(404);
      // Owner role is never assignable.
      expect((await api(owner.jar, "POST", `/api/projects/${pid}/members`, { userId: outsider.id, role: "owner" })).status).toBe(422);
      // Self-add is forbidden.
      expect((await api(owner.jar, "POST", `/api/projects/${pid}/members`, { userId: owner.id, role: "admin" })).status).toBe(403);

      // Admin cannot grant admin/owner, cannot touch owner or self, cannot modify another admin.
      expect((await api(admin.jar, "POST", `/api/projects/${pid}/members`, { userId: outsider.id, role: "admin" })).status).toBe(403);
      expect((await api(admin.jar, "PATCH", `/api/projects/${pid}/members/${owner.id}`, { role: "viewer" })).status).toBe(403);
      expect((await api(admin.jar, "PATCH", `/api/projects/${pid}/members/${admin.id}`, { role: "viewer" })).status).toBe(403);
      expect((await api(admin.jar, "DELETE", `/api/projects/${pid}/members/${owner.id}`)).status).toBe(403);
      expect((await api(admin.jar, "DELETE", `/api/projects/${pid}/members/${admin.id}`)).status).toBe(403);
      // Admin can manage editor/viewer.
      expect((await api(admin.jar, "PATCH", `/api/projects/${pid}/members/${editor.id}`, { role: "viewer" })).status).toBe(200);
      expect((await api(admin.jar, "DELETE", `/api/projects/${pid}/members/${viewer.id}`)).status).toBe(204);
      // Admin can add a viewer.
      expect((await api(admin.jar, "POST", `/api/projects/${pid}/members`, { userId: outsider.id, role: "viewer" })).status).toBe(201);

      // Editor cannot manage members or update the project.
      expect((await api(editor.jar, "POST", `/api/projects/${pid}/members`, { userId: viewer.id, role: "viewer" })).status).toBe(403);
      expect((await api(editor.jar, "PATCH", `/api/projects/${pid}`, { name: "x" })).status).toBe(403);
      // The removed viewer lost access entirely (non-members get 404).
      expect((await api(viewer.jar, "GET", `/api/projects/${pid}/members`)).status).toBe(404);
      // The newly added viewer (outsider was added as viewer) can read but not manage.
      expect((await api(outsider.jar, "GET", `/api/projects/${pid}/members`)).status).toBe(200);
      expect((await api(outsider.jar, "GET", `/api/projects/${pid}`)).status).toBe(200);
      expect((await api(outsider.jar, "PATCH", `/api/projects/${pid}`, { name: "x" })).status).toBe(403);
      expect((await api(outsider.jar, "DELETE", `/api/projects/${pid}`)).status).toBe(403);

      // Owner cannot promote to owner or change own role; can manage admin.
      expect((await api(owner.jar, "PATCH", `/api/projects/${pid}/members/${admin.id}`, { role: "owner" })).status).toBe(422);
      expect((await api(owner.jar, "PATCH", `/api/projects/${pid}/members/${owner.id}`, { role: "admin" })).status).toBe(403);
      expect((await api(owner.jar, "PATCH", `/api/projects/${pid}/members/${admin.id}`, { role: "editor" })).status).toBe(200);

      // Admin can no longer delete the project after being demoted.
      expect((await api(admin.jar, "DELETE", `/api/projects/${pid}`)).status).toBe(403);
      expect((await api(owner.jar, "DELETE", `/api/projects/${pid}`)).status).toBe(204);
    });

    it("returns 404 for non-members on project and member endpoints", async () => {
      const owner = await registerUser("iso-owner");
      const outsider = await registerUser("iso-outsider");
      const project = await api<{ data: { id: string } }>(owner.jar, "POST", "/api/projects", { name: "Private" });
      const pid = project.body.data.id;

      expect((await api(outsider.jar, "GET", `/api/projects/${pid}`)).status).toBe(404);
      expect((await api(outsider.jar, "PATCH", `/api/projects/${pid}`, { name: "x" })).status).toBe(404);
      expect((await api(outsider.jar, "DELETE", `/api/projects/${pid}`)).status).toBe(404);
      expect((await api(outsider.jar, "GET", `/api/projects/${pid}/members`)).status).toBe(404);
      expect((await api(outsider.jar, "POST", `/api/projects/${pid}/members`, { userId: outsider.id, role: "viewer" })).status).toBe(404);
      expect((await api(outsider.jar, "PATCH", `/api/projects/${pid}/members/${owner.id}`, { role: "viewer" })).status).toBe(404);
      expect((await api(outsider.jar, "DELETE", `/api/projects/${pid}/members/${owner.id}`)).status).toBe(404);
    });
  });
});
