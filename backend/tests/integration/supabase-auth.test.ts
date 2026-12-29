import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Client } from "pg";

/**
 * End-to-end RLS verification using REAL Supabase Auth + PostgREST.
 *
 * Unlike database.test.ts (which uses SET ROLE + JWT claim settings), this
 * suite signs users up through Supabase Auth, then calls the Data API
 * (PostgREST) with the returned access tokens. It verifies that actual JWT
 * claims flow through auth.uid() and the RLS policies behave as intended.
 *
 * Optional mode (default): skips if the local Supabase API is unreachable.
 * Required mode (KARSAVENA_REQUIRE_DB=1): fails if it is unreachable.
 */

const REQUIRE_DB = process.env.KARSAVENA_REQUIRE_DB === "1";

const SUPABASE_URL = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
// Default local-development anon key printed by the Supabase CLI for every
// local stack ("iss": "supabase-demo"). It is NOT a production credential and
// is invalid against any hosted project. Override with SUPABASE_ANON_KEY.
const ANON_KEY =
  process.env.SUPABASE_ANON_KEY ??
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0";
const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

async function supabaseApiAvailable(): Promise<boolean> {
  try {
    const response = await fetch(`${SUPABASE_URL}/auth/v1/health`, {
      signal: AbortSignal.timeout(1500),
    });
    return response.ok;
  } catch {
    return false;
  }
}

const apiAvailable = await supabaseApiAvailable();

if (REQUIRE_DB && !apiAvailable) {
  throw new Error(
    `KARSAVENA_REQUIRE_DB=1 but Supabase API is unreachable at ${SUPABASE_URL}. ` +
      `Start the local stack with "pnpm db:start".`,
  );
}

const describeAuth = REQUIRE_DB ? describe : describe.skipIf(!apiAvailable);

interface Session {
  userId: string;
  accessToken: string;
  email: string;
}

async function signUp(label: string, password: string): Promise<Session> {
  const email = `${label}-${crypto.randomUUID()}@example.test`;
  const response = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
    method: "POST",
    headers: { apikey: ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, data: { display_name: label } }),
  });
  const body = (await response.json()) as {
    access_token?: string;
    user?: { id: string };
    msg?: string;
  };
  if (!response.ok || !body.access_token || !body.user) {
    throw new Error(`signup failed: ${response.status} ${JSON.stringify(body)}`);
  }
  return { userId: body.user.id, accessToken: body.access_token, email };
}

interface RestResult {
  status: number;
  body: unknown;
}

async function rest(
  session: Session | null,
  method: string,
  path: string,
  body?: unknown,
  extraHeaders: Record<string, string> = {},
): Promise<RestResult> {
  const headers: Record<string, string> = {
    apikey: ANON_KEY,
    "Content-Type": "application/json",
    Prefer: "return=representation",
    ...extraHeaders,
  };
  if (session) headers.Authorization = `Bearer ${session.accessToken}`;
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let parsed: unknown = text;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    // keep raw text
  }
  return { status: response.status, body: parsed };
}

describeAuth("Supabase Auth + PostgREST RLS end-to-end", () => {
  const admin = new Client({ connectionString: TEST_DATABASE_URL });
  const createdUserIds: string[] = [];
  const password = "karsavena-test-password-123";

  let owner: Session;
  let viewer: Session;
  let outsider: Session;
  let projectId: string;

  beforeAll(async () => {
    await admin.connect();
    owner = await signUp("owner", password);
    viewer = await signUp("viewer", password);
    outsider = await signUp("outsider", password);
    createdUserIds.push(owner.userId, viewer.userId, outsider.userId);

    // Owner creates a project through the Data API as the authenticated user.
    const created = await rest(owner, "POST", "projects", {
      name: "E2E Project",
      owner_id: owner.userId,
    });
    expect(created.status).toBe(201);
    projectId = (created.body as Array<{ id: string }>)[0]!.id;

    // Owner adds the viewer through the Data API.
    const added = await rest(owner, "POST", "project_members", {
      project_id: projectId,
      user_id: viewer.userId,
      role: "viewer",
    });
    expect(added.status).toBe(201);
  });

  afterAll(async () => {
    await admin.query("delete from auth.users where id = any($1::uuid[])", [createdUserIds]);
    await admin.end();
  });

  it("creates a profile automatically on signup (visible only to self/collaborators)", async () => {
    const own = await rest(owner, "GET", `profiles?id=eq.${owner.userId}`);
    expect(own.status).toBe(200);
    expect((own.body as unknown[]).length).toBe(1);

    const outsiderSeesOwner = await rest(outsider, "GET", `profiles?id=eq.${owner.userId}`);
    expect(outsiderSeesOwner.status).toBe(200);
    expect(outsiderSeesOwner.body).toEqual([]);
  });

  it("rejects unauthenticated (anon) table access", async () => {
    const result = await rest(null, "GET", "projects");
    // anon has no table privileges and RLS is forced.
    expect([401, 403]).toContain(result.status);
  });

  it("lets the owner read the project and hides it from outsiders", async () => {
    const asOwner = await rest(owner, "GET", `projects?id=eq.${projectId}`);
    expect(asOwner.status).toBe(200);
    expect((asOwner.body as unknown[]).length).toBe(1);

    const asOutsider = await rest(outsider, "GET", `projects?id=eq.${projectId}`);
    expect(asOutsider.status).toBe(200);
    expect(asOutsider.body).toEqual([]);
  });

  it("blocks a viewer from creating content while allowing reads", async () => {
    const read = await rest(viewer, "GET", `projects?id=eq.${projectId}`);
    expect((read.body as unknown[]).length).toBe(1);

    const write = await rest(viewer, "POST", "ideas", {
      project_id: projectId,
      created_by: viewer.userId,
      title: "Viewer idea",
      raw_idea: "should be blocked",
    });
    expect(write.status).toBe(403);
  });

  it("allows the owner to create an idea and snapshots version 1", async () => {
    const created = await rest(owner, "POST", "ideas", {
      project_id: projectId,
      created_by: owner.userId,
      title: "Real idea",
      raw_idea: "raw content",
    });
    expect(created.status).toBe(201);
    const ideaId = (created.body as Array<{ id: string }>)[0]!.id;

    const versions = await rest(owner, "GET", `idea_versions?idea_id=eq.${ideaId}`);
    expect(versions.status).toBe(200);
    expect((versions.body as Array<{ version_number: number }>).map((v) => v.version_number)).toEqual([1]);

    const hidden = await rest(outsider, "GET", `idea_versions?idea_id=eq.${ideaId}`);
    expect(hidden.body).toEqual([]);
  });

  it("blocks an outsider from inserting into another project via forged project_id", async () => {
    const result = await rest(outsider, "POST", "ideas", {
      project_id: projectId,
      created_by: outsider.userId,
      title: "Forged",
      raw_idea: "forged",
    });
    expect(result.status).toBe(403);
  });

  it("prevents a viewer from escalating their own role", async () => {
    const result = await rest(
      viewer,
      "PATCH",
      `project_members?project_id=eq.${projectId}&user_id=eq.${viewer.userId}`,
      { role: "owner" },
    );
    // RLS filters the update to 0 rows; the role stays viewer.
    const check = await rest(owner, "GET", `project_members?project_id=eq.${projectId}&user_id=eq.${viewer.userId}`);
    expect((check.body as Array<{ role: string }>)[0]?.role).toBe("viewer");
    expect(result.status === 200 ? (result.body as unknown[]).length : 0).toBe(0);
  });

  it("allows an owner to delete the project (cascade) but not a viewer", async () => {
    const viewerDelete = await rest(viewer, "DELETE", `projects?id=eq.${projectId}`);
    expect(viewerDelete.status === 200 ? (viewerDelete.body as unknown[]).length : 0).toBe(0);

    const ownerDelete = await rest(owner, "DELETE", `projects?id=eq.${projectId}`);
    expect(ownerDelete.status).toBe(200);
    expect((ownerDelete.body as unknown[]).length).toBe(1);
  });
});
