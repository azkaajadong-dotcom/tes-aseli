import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Client, type QueryResultRow } from "pg";
import {
  apiAvailable,
  cleanupUsers,
  createAdminClient,
  registerTestUser,
  requireApiPrerequisites,
  startApiServer,
  TEST_DATABASE_URL,
  type ApiClient,
  type TestUser,
} from "./api-harness";

/**
 * Phase P — authorization & attribution hardening regressions (migration
 * 0037). Exercises the rules as the `authenticated` role through direct SQL
 * (the same path a signed-in client could use via the Data API) plus the
 * HTTP API for end-to-end behavior.
 */

const REQUIRE_DB = process.env.KARSAVENA_REQUIRE_DB === "1";

await requireApiPrerequisites();
const available = await apiAvailable();
const describeApi = REQUIRE_DB ? describe : describe.skipIf(!available);

describeApi("Phase P — authorization & attribution hardening (migration 0037)", () => {
  let client: ApiClient;
  let admin: Awaited<ReturnType<typeof createAdminClient>>;
  const createdEmails: string[] = [];

  async function api<T = unknown>(jar: TestUser["jar"] | null, method: string, path: string, body?: unknown) {
    return client.api<T>(jar, method, path, body);
  }

  async function registerUser(label: string): Promise<TestUser> {
    return registerTestUser(client, label, createdEmails);
  }

  async function createProject(owner: TestUser, name = "Authz Project"): Promise<string> {
    const result = await api<{ data: { id: string } }>(owner.jar, "POST", "/api/projects", { name });
    expect(result.status).toBe(201);
    return result.body.data.id;
  }

  /** Run SQL as the `authenticated` role for a user (single transaction). */
  async function asAuthenticated<T extends QueryResultRow = Record<string, unknown>>(
    userId: string,
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> {
    const c = new Client({ connectionString: TEST_DATABASE_URL });
    await c.connect();
    try {
      await c.query("begin");
      await c.query("set local role authenticated");
      await c.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
      const result = await c.query<T>(sql, params);
      await c.query("commit");
      return result.rows;
    } catch (error) {
      await c.query("rollback").catch(() => {});
      throw error;
    } finally {
      await c.end();
    }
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

  it("enforces membership management rules in the database (no admin escalation, no peer-admin changes, no self-modification)", async () => {
    const owner = await registerUser("mz-owner");
    const admin1 = await registerUser("mz-admin1");
    const admin2 = await registerUser("mz-admin2");
    const editor = await registerUser("mz-editor");
    const newcomer = await registerUser("mz-newcomer");
    const projectId = await createProject(owner);
    for (const [user, role] of [
      [admin1, "admin"],
      [admin2, "admin"],
      [editor, "editor"],
    ] as const) {
      expect((await api(owner.jar, "POST", `/api/projects/${projectId}/members`, { userId: user.id, role })).status).toBe(201);
    }

    // Admin cannot promote an editor to admin (or grant admin to a newcomer).
    await expect(
      asAuthenticated(admin1.id, "update public.project_members set role = 'admin' where project_id = $1 and user_id = $2", [projectId, editor.id]),
    ).rejects.toThrow(/cannot assign this role/i);
    await expect(
      asAuthenticated(admin1.id, "insert into public.project_members (project_id, user_id, role) values ($1, $2, 'admin')", [projectId, newcomer.id]),
    ).rejects.toThrow(/cannot assign this role/i);

    // Admin cannot demote/remove a peer admin, cannot modify themselves, cannot touch the owner.
    await expect(
      asAuthenticated(admin1.id, "update public.project_members set role = 'viewer' where project_id = $1 and user_id = $2", [projectId, admin2.id]),
    ).rejects.toThrow(/equal or higher role/i);
    await expect(
      asAuthenticated(admin1.id, "delete from public.project_members where project_id = $1 and user_id = $2", [projectId, admin2.id]),
    ).rejects.toThrow(/equal or higher role/i);
    await expect(
      asAuthenticated(admin1.id, "update public.project_members set role = 'viewer' where project_id = $1 and user_id = $2", [projectId, admin1.id]),
    ).rejects.toThrow(/own membership/i);
    // The owner membership row is filtered out by RLS for an admin (0 rows),
    // and remains owner (the existing protect_project_owner_membership trigger
    // still guards privileged writes).
    const ownerAttempt = await asAuthenticated(
      admin1.id,
      "update public.project_members set role = 'viewer' where project_id = $1 and role = 'owner' returning id",
      [projectId],
    );
    expect(ownerAttempt).toHaveLength(0);
    const ownerRow = await admin.query("select role from public.project_members where project_id = $1 and user_id = $2", [projectId, owner.id]);
    expect(ownerRow.rows[0]?.role).toBe("owner");

    // Membership identity and inviter are immutable; inviter must be the session user.
    await expect(
      asAuthenticated(admin1.id, "update public.project_members set user_id = $1 where project_id = $2 and user_id = $3", [newcomer.id, projectId, editor.id]),
    ).rejects.toThrow(/identity cannot be changed/i);
    await expect(
      asAuthenticated(admin1.id, "insert into public.project_members (project_id, user_id, role, invited_by) values ($1, $2, 'viewer', $3)", [projectId, newcomer.id, owner.id]),
    ).rejects.toThrow(/inviter must match/i);

    // Editor cannot manage membership at all.
    await expect(
      asAuthenticated(editor.id, "insert into public.project_members (project_id, user_id, role) values ($1, $2, 'viewer')", [projectId, newcomer.id]),
    ).rejects.toThrow(/only project owners and admins/i);

    // The legitimate API path still works; owner can demote an admin.
    expect((await api(owner.jar, "PATCH", `/api/projects/${projectId}/members/${admin2.id}`, { role: "editor" })).status).toBe(200);
    expect((await api(owner.jar, "POST", `/api/projects/${projectId}/members`, { userId: newcomer.id, role: "viewer" })).status).toBe(201);
  }, 60000);

  it("blocks forged or mutated attribution on insert/update across content tables", async () => {
    const owner = await registerUser("attr-owner");
    const editor = await registerUser("attr-editor");
    const projectId = await createProject(owner);
    expect((await api(owner.jar, "POST", `/api/projects/${projectId}/members`, { userId: editor.id, role: "editor" })).status).toBe(201);

    // Insert with another user's id (or none) as the actor is rejected.
    await expect(
      asAuthenticated(editor.id, "insert into public.references (project_id, title, source_type, source_url, created_by) values ($1, 'Forged', 'web', 'https://example.org', $2)", [projectId, owner.id]),
    ).rejects.toThrow(/reference creator must match/i);

    // A legitimate insert via SQL then mutated attribution updates are refused.
    const refId = crypto.randomUUID();
    await asAuthenticated(
      editor.id,
      "insert into public.references (id, project_id, title, source_type, source_url, created_by) values ($1, $2, 'Legit', 'web', 'https://example.org', $3)",
      [refId, projectId, editor.id],
    );
    await expect(
      asAuthenticated(editor.id, "update public.references set created_by = $1 where id = $2", [owner.id, refId]),
    ).rejects.toThrow(/reference creator cannot be changed/i);
    await expect(
      asAuthenticated(editor.id, "update public.references set created_by = null where id = $1", [refId]),
    ).rejects.toThrow(/reference creator cannot be changed/i);

    // Approval metadata requires approved status.
    await expect(
      asAuthenticated(editor.id, "update public.references set approved_by = $1, approved_at = now() where id = $2", [editor.id, refId]),
    ).rejects.toThrow(/approval metadata requires approved status/i);

    // idea_creator: insert with forged created_by is rejected; null creator insert rejected.
    await expect(
      asAuthenticated(editor.id, "insert into public.ideas (project_id, created_by, title, raw_idea) values ($1, $2, 'Forged', 'raw')", [projectId, owner.id]),
    ).rejects.toThrow(/idea creator must match/i);
    await expect(
      asAuthenticated(editor.id, "insert into public.ideas (project_id, title, raw_idea) values ($1, 'No creator', 'raw')", [projectId]),
    ).rejects.toThrow(/idea creator must match/i);

    // Legit idea, then creator/version manipulation is refused.
    const ideaId = crypto.randomUUID();
    await asAuthenticated(editor.id, "insert into public.ideas (id, project_id, created_by, title, raw_idea) values ($1, $2, $3, 'Legit idea', 'raw')", [ideaId, projectId, editor.id]);
    await expect(
      asAuthenticated(editor.id, "update public.ideas set created_by = $1 where id = $2", [owner.id, ideaId]),
    ).rejects.toThrow(/idea creator cannot be changed/i);
    await expect(
      asAuthenticated(editor.id, "update public.ideas set current_version = 42 where id = $1", [ideaId]),
    ).rejects.toThrow(/current version is managed by content versioning/i);
    await expect(
      asAuthenticated(editor.id, "update public.ideas set analysis = '{\"forged\":true}'::jsonb where id = $1", [ideaId]),
    ).rejects.toThrow(/analysis columns are managed/i);

    // Evaluation: null or forged created_by rejected; valid insert then mutation rejected.
    await expect(
      asAuthenticated(editor.id, "insert into public.evaluations (project_id, evaluation_type, data_classification, title, content) values ($1, 'risk', 'user_provided', 'E', 'C')", [projectId]),
    ).rejects.toThrow(/evaluation creator must match/i);
    const evalId = crypto.randomUUID();
    await asAuthenticated(
      editor.id,
      "insert into public.evaluations (id, project_id, created_by, evaluation_type, data_classification, title, content) values ($1, $2, $3, 'risk', 'user_provided', 'E', 'C')",
      [evalId, projectId, editor.id],
    );
    await expect(
      asAuthenticated(editor.id, "update public.evaluations set created_by = $1 where id = $2", [owner.id, evalId]),
    ).rejects.toThrow(/evaluation creator cannot be changed/i);

    // Evidence collector, assumption creator and decision actor follow the same rule.
    await expect(
      asAuthenticated(editor.id, "insert into public.evidence_records (project_id, evidence_type, title, description, provenance, collected_by) values ($1, 'observation', 'T', 'D', 'P', $2)", [projectId, owner.id]),
    ).rejects.toThrow(/evidence collector must match/i);
    await expect(
      asAuthenticated(editor.id, "insert into public.assumptions (project_id, statement, created_by) values ($1, 'S', $2)", [projectId, owner.id]),
    ).rejects.toThrow(/assumption creator must match/i);
    await expect(
      asAuthenticated(editor.id, "insert into public.decisions (project_id, title, rationale, decided_by) values ($1, 'D', 'R', $2)", [projectId, owner.id]),
    ).rejects.toThrow(/decision actor must match/i);
  }, 60000);

  it("makes idea hard-deletion owner-only at the database and keeps extracted-element source immutable", async () => {
    const owner = await registerUser("del2-owner");
    const editor = await registerUser("del2-editor");
    const projectId = await createProject(owner);
    expect((await api(owner.jar, "POST", `/api/projects/${projectId}/members`, { userId: editor.id, role: "editor" })).status).toBe(201);

    const idea = await api<{ data: { id: string } }>(editor.jar, "POST", `/api/projects/${projectId}/ideas`, {
      title: "Editor idea",
      rawIdea: "An idea for delete-policy testing",
    });
    expect(idea.status).toBe(201);

    // Direct Data API delete as the editor is filtered out by the owner-only policy.
    const deleted = await asAuthenticated(
      editor.id,
      "delete from public.ideas where id = $1 returning id",
      [idea.body.data.id],
    );
    expect(deleted).toHaveLength(0);
    // The API maps the editor's attempt to 403 (owner-only project:delete).
    expect((await api(editor.jar, "DELETE", `/api/ideas/${idea.body.data.id}`)).status).toBe(403);

    // Extracted element source reference cannot be repointed to another reference.
    const refA = await api<{ data: { id: string } }>(editor.jar, "POST", `/api/projects/${projectId}/references`, {
      title: "Ref A",
      sourceType: "web",
      sourceUrl: "https://example.org/a",
    });
    const refB = await api<{ data: { id: string } }>(editor.jar, "POST", `/api/projects/${projectId}/references`, {
      title: "Ref B",
      sourceType: "web",
      sourceUrl: "https://example.org/b",
    });
    const element = await api<{ data: { id: string } }>(editor.jar, "POST", `/api/references/${refA.body.data.id}/elements`, {
      label: "Element",
      elementType: "other",
      content: "Element content",
    });
    expect(element.status).toBe(201);
    await expect(
      asAuthenticated(editor.id, "update public.extracted_elements set reference_id = $1 where id = $2", [refB.body.data.id, element.body.data.id]),
    ).rejects.toThrow(/extracted element provenance cannot be changed/i);
  }, 60000);

  it("revokes direct idea_analyses inserts and exposes only the persist_idea_analysis RPC", async () => {
    const owner = await registerUser("ia2-owner");
    const viewer = await registerUser("ia2-viewer");
    const projectId = await createProject(owner);
    expect((await api(owner.jar, "POST", `/api/projects/${projectId}/members`, { userId: viewer.id, role: "viewer" })).status).toBe(201);
    const idea = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/ideas`, {
      title: "Analysis RPC idea",
      rawIdea: "Idea for analysis persistence RPC tests",
    });
    expect(idea.status).toBe(201);
    const versions = await api<{ data: Array<{ id: string }> }>(owner.jar, "GET", `/api/ideas/${idea.body.data.id}/versions`);
    const versionId = versions.body.data[0]!.id;

    // Direct table inserts are denied for both owner and viewer.
    for (const actor of [owner, viewer]) {
      await expect(
        asAuthenticated(
          actor.id,
          "insert into public.idea_analyses (project_id, idea_id, idea_version_id, created_by, output, prompt_id, prompt_version, model_id) values ($1, $2, $3, $4, '{}'::jsonb, 'idea.analysis', '3.0.0', 'mock/balanced')",
          [projectId, idea.body.data.id, versionId, actor.id],
        ),
      ).rejects.toThrow(/permission denied/i);
    }

    // Viewer calling the RPC is refused by the permission re-check.
    await expect(
      asAuthenticated(viewer.id, "select * from public.persist_idea_analysis($1, $2, $3, 'idea_analysis', '{}'::jsonb, 'idea.analysis', '3.0.0', 'mock/balanced', null, false)", [
        projectId,
        idea.body.data.id,
        versionId,
      ]),
    ).rejects.toThrow(/not authorized/i);

    // Owner calling the RPC without any recorded AI provider request is
    // refused by the provenance attestation (0038): a session user cannot
    // fabricate an AI analysis row without a successful ai_usage_logs attempt.
    await expect(
      asAuthenticated(owner.id, "select * from public.persist_idea_analysis($1, $2, $3, 'idea_analysis', '{}'::jsonb, 'idea.analysis', '3.0.0', 'mock/balanced', null, false)", [
        projectId,
        idea.body.data.id,
        versionId,
      ]),
    ).rejects.toThrow(/attested successful AI request/i);

    // With a real (admin-recorded) successful provider attempt for the same
    // request group, the owner can persist through the RPC; the row records
    // the session user as created_by.
    const requestGroupId = crypto.randomUUID();
    await admin.query(
      "insert into public.ai_usage_logs (request_group_id, attempt_index, user_id, project_id, feature_name, model_id, request_status, prompt_id, prompt_version, task_tier) values ($1, 0, $2, $3, 'idea_analysis', 'mock/balanced', 'success', 'idea.analysis', '3.0.0', 'balanced')",
      [requestGroupId, owner.id, projectId],
    );
    const persisted = await asAuthenticated<{ id: string; created_by: string }>(
      owner.id,
      "select * from public.persist_idea_analysis($1, $2, $3, 'idea_analysis', '{}'::jsonb, 'idea.analysis', '3.0.0', 'mock/balanced', $4, false)",
      [projectId, idea.body.data.id, versionId, requestGroupId],
    );
    expect(persisted).toHaveLength(1);
    expect(persisted[0]?.created_by).toBe(owner.id);
  }, 60000);
});

describeApi("Phase RC — AI provenance forgery guards (migration 0038)", () => {
  let client: ApiClient;
  let admin: Awaited<ReturnType<typeof createAdminClient>>;
  const createdEmails: string[] = [];

  async function api<T = unknown>(jar: TestUser["jar"] | null, method: string, path: string, body?: unknown) {
    return client.api<T>(jar, method, path, body);
  }
  async function asAuthenticated<T extends QueryResultRow = Record<string, unknown>>(
    userId: string,
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> {
    const c = new Client({ connectionString: TEST_DATABASE_URL });
    await c.connect();
    try {
      await c.query("begin");
      await c.query("set local role authenticated");
      await c.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
      const result = await c.query<T>(sql, params);
      await c.query("commit");
      return result.rows;
    } catch (error) {
      await c.query("rollback").catch(() => {});
      throw error;
    } finally {
      await c.end();
    }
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

  it("blocks session users from forging AI-origin content and AI run ledgers via the Data API", async () => {
    const owner = await registerTestUser(client, "rc-forge-owner", createdEmails);
    const projectRes = await api<{ data: { id: string } }>(owner.jar, "POST", "/api/projects", { name: "Forge Project" });
    const projectId = projectRes.body.data.id;
    const ideaRes = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/ideas`, {
      title: "Forge idea",
      rawIdea: "Idea for provenance forgery tests",
    });
    const ideaId = ideaRes.body.data.id;
    const versions = await api<{ data: Array<{ id: string }> }>(owner.jar, "GET", `/api/ideas/${ideaId}/versions`);
    const versionId = versions.body.data[0]!.id;
    const referenceRes = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/references`, {
      title: "Forge reference",
      sourceType: "web",
      sourceUrl: "https://example.org/forge",
    });
    const referenceId = referenceRes.body.data.id;

    // AI concept without a generation run.
    await expect(
      asAuthenticated(
        owner.id,
        "insert into public.concepts (project_id, idea_id, created_by, title, description, origin) values ($1, $2, $3, 'Fake AI', 'd', 'ai_suggestion')",
        [projectId, ideaId, owner.id],
      ),
    ).rejects.toThrow(/AI-suggested concepts must be created through concept generation/i);

    // AI-extracted element without an extraction run.
    await expect(
      asAuthenticated(
        owner.id,
        "insert into public.extracted_elements (reference_id, project_id, created_by, label, content, origin) values ($1, $2, $3, 'L', 'C', 'ai_suggestion')",
        [referenceId, projectId, owner.id],
      ),
    ).rejects.toThrow(/AI-extracted elements must be created through reference extraction/i);

    // AI-suggested reference without a stored suggestion lead.
    await expect(
      asAuthenticated(
        owner.id,
        "insert into public.references (project_id, created_by, title, source_type, source_url, origin) values ($1, $2, 'Fake AI ref', 'web', 'https://example.org', 'ai_suggestion')",
        [projectId, owner.id],
      ),
    ).rejects.toThrow(/AI-suggested references must be created from a stored suggestion/i);

    // AI assumption (no AI path exists).
    await expect(
      asAuthenticated(
        owner.id,
        "insert into public.assumptions (project_id, created_by, statement, origin) values ($1, $2, 'Fake AI assumption', 'ai_suggestion')",
        [projectId, owner.id],
      ),
    ).rejects.toThrow(/assumption origin is managed by the server/i);

    // AI prediction evaluation without a suggestion run.
    await expect(
      asAuthenticated(
        owner.id,
        "insert into public.evaluations (project_id, created_by, evaluation_type, data_classification, title, content, source_model) values ($1, $2, 'feasibility', 'ai_prediction', 'Fake', 'C', 'forged-model')",
        [projectId, owner.id],
      ),
    ).rejects.toThrow(/AI predictions must be created through evaluation suggestions/i);

    // AI blueprint without an attested successful AI request.
    await expect(
      asAuthenticated(
        owner.id,
        "insert into public.blueprints (project_id, created_by, title, content, generation_type, generation_model) values ($1, $2, 'Fake AI blueprint', '{}'::jsonb, 'ai', 'forged-model')",
        [projectId, owner.id],
      ),
    ).rejects.toThrow(/attested successful AI request/i);

    // Calling the persist RPC directly without any provider attempt.
    await expect(
      asAuthenticated(
        owner.id,
        "select * from public.persist_idea_analysis($1, $2, $3, 'idea_analysis', '{}'::jsonb, 'idea.analysis', '3.0.0', 'forged-model', null, false)",
        [projectId, ideaId, versionId],
      ),
    ).rejects.toThrow(/attested successful AI request/i);

    // A non-AI (human) installer path still works normally.
    const human = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/ideas/${ideaId}/concepts`, {
      title: "Human concept",
      description: "A normal human concept",
    });
    expect(human.status).toBe(201);
  }, 60000);

  it("accepts a legitimately attested AI request and rejects an attempt recorded for another user/project", async () => {
    const owner = await registerTestUser(client, "rc-attest-owner", createdEmails);
    const other = await registerTestUser(client, "rc-attest-other", createdEmails);
    const projectRes = await api<{ data: { id: string } }>(owner.jar, "POST", "/api/projects", { name: "Attest Project" });
    const projectId = projectRes.body.data.id;
    const otherProjectRes = await api<{ data: { id: string } }>(other.jar, "POST", "/api/projects", { name: "Other Project" });
    const otherProjectId = otherProjectRes.body.data.id;
    const ideaRes = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/ideas`, {
      title: "Attest idea",
      rawIdea: "Idea for attestation tests",
    });
    const ideaId = ideaRes.body.data.id;
    const versions = await api<{ data: Array<{ id: string }> }>(owner.jar, "GET", `/api/ideas/${ideaId}/versions`);
    const versionId = versions.body.data[0]!.id;

    // Attestation recorded for ANOTHER user's attempt in the owner's project.
    const foreignGroup = crypto.randomUUID();
    await admin.query(
      "insert into public.ai_usage_logs (request_group_id, attempt_index, user_id, project_id, feature_name, model_id, request_status) values ($1, 0, $2, $3, 'idea_analysis', 'm', 'success')",
      [foreignGroup, other.id, projectId],
    );
    await expect(
      asAuthenticated(
        owner.id,
        "select * from public.persist_idea_analysis($1, $2, $3, 'idea_analysis', '{}'::jsonb, 'idea.analysis', '3.0.0', 'm', $4, false)",
        [projectId, ideaId, versionId, foreignGroup],
      ),
    ).rejects.toThrow(/attested successful AI request/i);

    // Failed attempt (not 'success') is not an attestation either.
    const failedGroup = crypto.randomUUID();
    await admin.query(
      "insert into public.ai_usage_logs (request_group_id, attempt_index, user_id, project_id, feature_name, model_id, request_status) values ($1, 0, $2, $3, 'idea_analysis', 'm', 'error')",
      [failedGroup, owner.id, projectId],
    );
    await expect(
      asAuthenticated(
        owner.id,
        "select * from public.persist_idea_analysis($1, $2, $3, 'idea_analysis', '{}'::jsonb, 'idea.analysis', '3.0.0', 'm', $4, false)",
        [projectId, ideaId, versionId, failedGroup],
      ),
    ).rejects.toThrow(/attested successful AI request/i);

    // Success for the owner in ANOTHER project does not attest this project.
    const wrongProjectGroup = crypto.randomUUID();
    await admin.query(
      "insert into public.ai_usage_logs (request_group_id, attempt_index, user_id, project_id, feature_name, model_id, request_status) values ($1, 0, $2, $3, 'idea_analysis', 'm', 'success')",
      [wrongProjectGroup, owner.id, otherProjectId],
    );
    await expect(
      asAuthenticated(
        owner.id,
        "select * from public.persist_idea_analysis($1, $2, $3, 'idea_analysis', '{}'::jsonb, 'idea.analysis', '3.0.0', 'm', $4, false)",
        [projectId, ideaId, versionId, wrongProjectGroup],
      ),
    ).rejects.toThrow(/attested successful AI request/i);

    // The correct combination succeeds.
    const okGroup = crypto.randomUUID();
    await admin.query(
      "insert into public.ai_usage_logs (request_group_id, attempt_index, user_id, project_id, feature_name, model_id, request_status) values ($1, 0, $2, $3, 'idea_analysis', 'm', 'success')",
      [okGroup, owner.id, projectId],
    );
    const persisted = await asAuthenticated<{ id: string }>(
      owner.id,
      "select * from public.persist_idea_analysis($1, $2, $3, 'idea_analysis', '{}'::jsonb, 'idea.analysis', '3.0.0', 'm', $4, false)",
      [projectId, ideaId, versionId, okGroup],
    );
    expect(persisted).toHaveLength(1);
  }, 60000);
});
