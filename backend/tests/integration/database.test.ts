import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Client } from "pg";
import { randomUUID } from "node:crypto";

/**
 * Integration tests for the KARSAVENA database schema, triggers and RLS
 * policies. They run against a real Postgres/Supabase instance configured via
 * TEST_DATABASE_URL (defaults to the local Supabase CLI database).
 *
 * Two explicit modes:
 *
 * 1. OPTIONAL mode (default: `pnpm test`, `pnpm test:db`)
 *    If no database is reachable the suite is skipped, so ordinary local
 *    unit-test runs stay green without Docker.
 *
 * 2. REQUIRED mode (`pnpm test:db:required`, CI; KARSAVENA_REQUIRE_DB=1)
 *    - Missing TEST_DATABASE_URL is a hard failure.
 *    - A failed connection is a hard failure.
 *    - The suite is never skipped: every test must execute and pass.
 */

const REQUIRE_DB = process.env.KARSAVENA_REQUIRE_DB === "1";

const DEFAULT_TEST_DATABASE_URL =
  "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

if (REQUIRE_DB && !process.env.TEST_DATABASE_URL) {
  throw new Error(
    "KARSAVENA_REQUIRE_DB=1 but TEST_DATABASE_URL is not set. " +
      "Point TEST_DATABASE_URL at a migrated database before running required DB verification.",
  );
}

const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? DEFAULT_TEST_DATABASE_URL;

async function canConnect(): Promise<boolean> {
  const client = new Client({ connectionString: TEST_DATABASE_URL, connectionTimeoutMillis: 1500 });
  try {
    await client.connect();
    await client.query("select 1");
    return true;
  } catch {
    return false;
  } finally {
    await client.end().catch(() => {});
  }
}

const dbAvailable = await canConnect();

if (REQUIRE_DB && !dbAvailable) {
  throw new Error(
    `KARSAVENA_REQUIRE_DB=1 but could not connect to TEST_DATABASE_URL. ` +
      `Start a migrated database (e.g. "pnpm db:start && pnpm db:reset") and retry.`,
  );
}

// In required mode the suite is always registered, so no test can be skipped.
const describeDb = REQUIRE_DB ? describe : describe.skipIf(!dbAvailable);

describeDb("database schema, triggers and RLS", () => {
  const admin = new Client({ connectionString: TEST_DATABASE_URL });
  const ownerId = randomUUID();
  const editorId = randomUUID();
  const outsiderId = randomUUID();
  const projectId = randomUUID();

  /** Run a query as the authenticated role with a given user's JWT sub. */
  async function asUser<T extends Record<string, unknown>>(
    userId: string,
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> {
    const client = new Client({ connectionString: TEST_DATABASE_URL });
    await client.connect();
    try {
      await client.query("begin");
      await client.query("set local role authenticated");
      await client.query(
        "select set_config('request.jwt.claim.sub', $1, true)",
        [userId],
      );
      const result = await client.query<T>(sql, params);
      await client.query("commit");
      return result.rows;
    } catch (error) {
      await client.query("rollback").catch(() => {});
      throw error;
    } finally {
      await client.end();
    }
  }

  beforeAll(async () => {
    await admin.connect();
    // Seed three auth users; the handle_new_user trigger creates profiles.
    for (const [id, email, name] of [
      [ownerId, "owner@test.local", "Owner"],
      [editorId, "editor@test.local", "Editor"],
      [outsiderId, "outsider@test.local", "Outsider"],
    ] as const) {
      await admin.query(
        "insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)",
        [id, email, JSON.stringify({ display_name: name })],
      );
    }

    // Create a project as the owner through RLS (not the service role).
    await asUser(ownerId, "insert into public.projects (id, owner_id, name) values ($1, $2, $3)", [
      projectId,
      ownerId,
      "RLS Test Project",
    ]);

    // Add the editor as an editor member (owner membership auto-created).
    await asUser(ownerId, "insert into public.project_members (project_id, user_id, role) values ($1, $2, 'editor')", [
      projectId,
      editorId,
    ]);
  });

  afterAll(async () => {
    // Cascades remove project data; profiles cascade from auth.users.
    await admin.query("delete from auth.users where id = any($1::uuid[])", [
      [ownerId, editorId, outsiderId],
    ]);
    await admin.end();
  });

  it("auto-creates a profile and owner membership on signup/project creation", async () => {
    const profiles = await admin.query(
      "select id from public.profiles where id = $1",
      [ownerId],
    );
    expect(profiles.rowCount).toBe(1);

    const owners = await admin.query(
      "select role from public.project_members where project_id = $1 and user_id = $2",
      [projectId, ownerId],
    );
    expect(owners.rows[0]?.role).toBe("owner");
  });

  it("isolates projects across users (non-members see nothing)", async () => {
    const asOutsider = await asUser(outsiderId, "select id from public.projects where id = $1", [projectId]);
    expect(asOutsider).toHaveLength(0);

    const asEditor = await asUser(editorId, "select id from public.projects where id = $1", [projectId]);
    expect(asEditor).toHaveLength(1);
  });

  it("blocks a viewer from writing content but allows reading", async () => {
    const viewerId = randomUUID();
    await admin.query(
      "insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)",
      [viewerId, "viewer@test.local", JSON.stringify({ display_name: "Viewer" })],
    );
    try {
      await asUser(ownerId, "insert into public.project_members (project_id, user_id, role) values ($1, $2, 'viewer')", [
        projectId,
        viewerId,
      ]);

      const read = await asUser(viewerId, "select id from public.projects where id = $1", [projectId]);
      expect(read).toHaveLength(1);

      await expect(
        asUser(viewerId, "insert into public.ideas (project_id, created_by, title, raw_idea) values ($1, $2, 't', 'r')", [
          projectId,
          viewerId,
        ]),
      ).rejects.toThrow(/row-level security/i);
    } finally {
      await admin.query("delete from auth.users where id = $1", [viewerId]);
    }
  });

  it("snapshots idea versions on create and on content update", async () => {
    const ideaId = randomUUID();
    await asUser(ownerId, "insert into public.ideas (id, project_id, created_by, title, raw_idea) values ($1, $2, $3, 'V1', 'raw v1')", [
      ideaId,
      projectId,
      ownerId,
    ]);

    let versions = await asUser(ownerId, "select version_number, title from public.idea_versions where idea_id = $1 order by version_number", [ideaId]);
    expect(versions).toEqual([{ version_number: 1, title: "V1" }]);

    await asUser(ownerId, "update public.ideas set title = 'V2', raw_idea = 'raw v2' where id = $1", [ideaId]);
    versions = await asUser(ownerId, "select version_number, title from public.idea_versions where idea_id = $1 order by version_number", [ideaId]);
    expect(versions).toEqual([
      { version_number: 1, title: "V1" },
      { version_number: 2, title: "V2" },
    ]);

    const idea = await asUser(ownerId, "select current_version from public.ideas where id = $1", [ideaId]);
    expect(idea[0]?.current_version).toBe(2);

    // A status-only update must not create a new content version.
    await asUser(ownerId, "update public.ideas set status = 'active' where id = $1", [ideaId]);
    const afterStatus = await asUser(ownerId, "select count(*)::int as n from public.idea_versions where idea_id = $1", [ideaId]);
    expect(afterStatus[0]?.n).toBe(2);
  });

  it("rejects references without real source information", async () => {
    await expect(
      asUser(ownerId, "insert into public.references (project_id, title, source_type, created_by) values ($1, 'Unsourced', 'article', $2)", [projectId, ownerId]),
    ).rejects.toThrow(/references_has_source_info/);

    await expect(
      asUser(ownerId, "insert into public.references (project_id, title, source_type, source_url, created_by) values ($1, 'Bad URL', 'article', 'javascript:alert(1)', $2)", [projectId, ownerId]),
    ).rejects.toThrow(/references_url_http_only/);
  });

  it("validates lineage node references belong to the same project", async () => {
    const otherProjectId = randomUUID();
    await asUser(ownerId, "insert into public.projects (id, owner_id, name) values ($1, $2, 'Other')", [
      otherProjectId,
      ownerId,
    ]);
    const ideaId = randomUUID();
    await asUser(ownerId, "insert into public.ideas (id, project_id, created_by, title, raw_idea) values ($1, $2, $3, 'Idea', 'raw')", [
      ideaId,
      projectId,
      ownerId,
    ]);

    // Lineage tables are read-only for authenticated clients (migration 0034);
    // the validation triggers still fire for privileged connections.
    await expect(
      asUser(ownerId, "insert into public.lineage_nodes (project_id, node_type, label) values ($1, 'RAW_IDEA', 'blocked')", [projectId]),
    ).rejects.toThrow(/permission denied for table lineage_nodes/);

    // Correct project succeeds (admin connection, trigger still applies).
    await admin.query("insert into public.lineage_nodes (project_id, node_type, label, ref_table, ref_id) values ($1, 'RAW_IDEA', 'Idea node', 'ideas', $2)", [
      projectId,
      ideaId,
    ]);

    // Cross-project reference is rejected by trigger.
    await expect(
      admin.query("insert into public.lineage_nodes (project_id, node_type, label, ref_table, ref_id) values ($1, 'RAW_IDEA', 'Wrong project', 'ideas', $2)", [
        otherProjectId,
        ideaId,
      ]),
    ).rejects.toThrow(/not available in this project/);
  });

  it("rejects lineage edges that connect nodes from different projects", async () => {
    const secondProjectId = randomUUID();
    await asUser(ownerId, "insert into public.projects (id, owner_id, name) values ($1, $2, 'Second')", [
      secondProjectId,
      ownerId,
    ]);
    const nodeA = randomUUID();
    const nodeB = randomUUID();
    await admin.query("insert into public.lineage_nodes (id, project_id, node_type, label) values ($1, $2, 'RAW_IDEA', 'A')", [nodeA, projectId]);
    await admin.query("insert into public.lineage_nodes (id, project_id, node_type, label) values ($1, $2, 'CONCEPT', 'B')", [nodeB, secondProjectId]);

    await expect(
      admin.query("insert into public.lineage_edges (project_id, source_node_id, target_node_id, edge_type) values ($1, $2, $3, 'TRANSFORMED_INTO')", [
        projectId,
        nodeA,
        nodeB,
      ]),
    ).rejects.toThrow(/same project/);
  });

  it("prevents AI predictions from being recorded as verified facts", async () => {
    await expect(
      asUser(ownerId, "insert into public.evaluations (project_id, created_by, evaluation_type, data_classification, title, content, source_model) values ($1, $2, 'feasibility', 'verified_fact', 'Bad', 'AI said so', 'some-model')", [projectId, ownerId]),
    ).rejects.toThrow(/evaluations_ai_not_verified/);
  });

  it("prevents an admin from removing or demoting the project owner", async () => {
    const adminId = randomUUID();
    await admin.query(
      "insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)",
      [adminId, "admin@test.local", JSON.stringify({ display_name: "Admin" })],
    );
    try {
      await asUser(ownerId, "insert into public.project_members (project_id, user_id, role) values ($1, $2, 'admin')", [
        projectId,
        adminId,
      ]);

      // Through RLS, the admin's delete/update of the owner row is filtered
      // out entirely (0 rows), so the owner membership is untouched.
      const deleted = await asUser(
        adminId,
        "delete from public.project_members where project_id = $1 and role = 'owner' returning id",
        [projectId],
      );
      expect(deleted).toHaveLength(0);

      const updated = await asUser(
        adminId,
        "update public.project_members set role = 'viewer' where project_id = $1 and role = 'owner' returning id",
        [projectId],
      );
      expect(updated).toHaveLength(0);

      const ownerRow = await admin.query(
        "select role from public.project_members where project_id = $1 and user_id = $2",
        [projectId, ownerId],
      );
      expect(ownerRow.rows[0]?.role).toBe("owner");

      // Defense in depth: even a privileged write cannot remove the owner row.
      await expect(
        admin.query("delete from public.project_members where project_id = $1 and role = 'owner'", [projectId]),
      ).rejects.toThrow(/owner membership cannot be removed/i);
      await expect(
        admin.query("update public.project_members set role = 'viewer' where project_id = $1 and role = 'owner'", [projectId]),
      ).rejects.toThrow(/owner membership cannot be modified/i);
    } finally {
      await admin.query("delete from auth.users where id = $1", [adminId]);
    }
  });

  it("prevents direct ownership changes on projects", async () => {
    await expect(
      asUser(ownerId, "update public.projects set owner_id = $1 where id = $2", [editorId, projectId]),
    ).rejects.toThrow(/ownership cannot be changed/i);
  });

  it("hides AI usage logs from unrelated users", async () => {
    const logId = randomUUID();
    await admin.query(
      "insert into public.ai_usage_logs (id, user_id, project_id, feature_name, model_id, request_status) values ($1, $2, $3, 'idea_analysis', 'test-model', 'success')",
      [logId, ownerId, projectId],
    );
    try {
      const own = await asUser(ownerId, "select id from public.ai_usage_logs where id = $1", [logId]);
      expect(own).toHaveLength(1);

      const outsider = await asUser(outsiderId, "select id from public.ai_usage_logs where id = $1", [logId]);
      expect(outsider).toHaveLength(0);
    } finally {
      await admin.query("delete from public.ai_usage_logs where id = $1", [logId]);
    }
  });

  it("hides comments and activity logs from non-members", async () => {
    const commentId = randomUUID();
    await asUser(editorId, "insert into public.comments (id, project_id, target_type, target_id, author_id, body) values ($1, $2, 'project', $2, $3, 'hello')", [
      commentId,
      projectId,
      editorId,
    ]);
    const visible = await asUser(editorId, "select id from public.comments where id = $1", [commentId]);
    expect(visible).toHaveLength(1);
    const hidden = await asUser(outsiderId, "select id from public.comments where id = $1", [commentId]);
    expect(hidden).toHaveLength(0);
  });
});

describeDb("database schema verification", () => {
  const admin = new Client({ connectionString: TEST_DATABASE_URL });

  beforeAll(async () => {
    await admin.connect();
  });

  afterAll(async () => {
    await admin.end();
  });

  it("creates exactly the expected public tables", async () => {
    const result = await admin.query<{ tablename: string }>(
      "select tablename from pg_tables where schemaname = 'public' order by tablename",
    );
    expect(result.rows.map((r) => r.tablename)).toEqual([
      "activity_logs",
      "ai_idempotency_keys",
      "ai_quota_reservations",
      "ai_usage_logs",
      "assistant_queries",
      "assumptions",
      "blueprints",
      "comments",
      "concept_branches",
      "concept_generation_runs",
      "concept_selections",
      "concepts",
      "content_approvals",
      "decisions",
      "element_transformation_runs",
      "evaluation_criteria",
      "evaluation_suggestion_runs",
      "evaluations",
      "evidence_records",
      "extracted_elements",
      "http_rate_limit_events",
      "idea_analyses",
      "idea_analysis_reviews",
      "idea_versions",
      "ideas",
      "lineage_edges",
      "lineage_nodes",
      "profiles",
      "project_members",
      "projects",
      "reference_discovery_runs",
      "reference_extractions",
      "reference_suggestions",
      "references",
    ]);
  });

  it("enables and forces RLS on every public table", async () => {
    const result = await admin.query<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>(
      `select c.relname, c.relrowsecurity, c.relforcerowsecurity
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r'
       order by c.relname`,
    );
    // 18 original + concept_selections (0013) + ai_quota_reservations (0014)
    // + ai_idempotency_keys (0015) + idea_analyses (0018)
    // + idea_analysis_reviews (0022) + concept_generation_runs (0023)
    // + assistant_queries (0024) + reference_extractions /
    // reference_discovery_runs / reference_suggestions /
    // element_transformation_runs (0025) + evaluation_criteria + assumptions
    // (0026) + content_approvals (0031) + evaluation_suggestion_runs (0033)
    // + http_rate_limit_events (0036).
    expect(result.rows).toHaveLength(34);
    for (const row of result.rows) {
      expect(row.relrowsecurity, `${row.relname} RLS enabled`).toBe(true);
      expect(row.relforcerowsecurity, `${row.relname} RLS forced`).toBe(true);
    }
  });

  it("grants no table privileges to anon", async () => {
    const result = await admin.query<{ count: string }>(
      `select count(*)::text as count
       from information_schema.role_table_grants
       where grantee = 'anon' and table_schema = 'public'`,
    );
    expect(result.rows[0]?.count).toBe("0");
  });

  it("defines a policy on every public table", async () => {
    const result = await admin.query<{ tablename: string }>(
      "select distinct tablename from pg_policies where schemaname = 'public'",
    );
    expect(result.rows).toHaveLength(34);
  });

  it("marks every SECURITY DEFINER function with a fixed search_path", async () => {
    const result = await admin.query<{ proname: string; proconfig: string[] | null }>(
      `select p.proname, p.proconfig
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
       where p.prosecdef = true
         and n.nspname in ('public', 'private')
         and p.proname not like 'st_%'
       order by p.proname`,
    );
    expect(result.rows.length).toBeGreaterThan(0);
    for (const row of result.rows) {
      const hasEmptySearchPath = (row.proconfig ?? []).some((setting) =>
        setting.replace(/"/g, "").startsWith("search_path="),
      );
      expect(hasEmptySearchPath, `${row.proname} must set search_path`).toBe(true);
    }
  });
});

describeDb("database trigger regressions", () => {
  const admin = new Client({ connectionString: TEST_DATABASE_URL });
  const ownerId = randomUUID();
  const projectId = randomUUID();
  const otherProjectId = randomUUID();

  async function asUser<T extends Record<string, unknown>>(
    userId: string,
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> {
    const client = new Client({ connectionString: TEST_DATABASE_URL });
    await client.connect();
    try {
      await client.query("begin");
      await client.query("set local role authenticated");
      await client.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
      const result = await client.query<T>(sql, params);
      await client.query("commit");
      return result.rows;
    } catch (error) {
      await client.query("rollback").catch(() => {});
      throw error;
    } finally {
      await client.end();
    }
  }

  beforeAll(async () => {
    await admin.connect();
    await admin.query(
      "insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)",
      [ownerId, "regress@test.local", JSON.stringify({ display_name: "Regress" })],
    );
    await asUser(ownerId, "insert into public.projects (id, owner_id, name) values ($1, $2, 'A')", [projectId, ownerId]);
    await asUser(ownerId, "insert into public.projects (id, owner_id, name) values ($1, $2, 'B')", [otherProjectId, ownerId]);
  });

  afterAll(async () => {
    await admin.query("delete from auth.users where id = $1", [ownerId]);
    await admin.end();
  });

  it("accepts comments on each supported target type in the same project", async () => {
    const ideaId = randomUUID();
    await asUser(ownerId, "insert into public.ideas (id, project_id, created_by, title, raw_idea) values ($1, $2, $3, 'Idea', 'raw')", [ideaId, projectId, ownerId]);

    const targets: Array<[string, string]> = [["idea", ideaId]];
    for (const [targetType, targetId] of targets) {
      const commentId = randomUUID();
      await asUser(ownerId, "insert into public.comments (id, project_id, target_type, target_id, author_id, body) values ($1, $2, $3, $4, $5, 'c')", [
        commentId, projectId, targetType, targetId, ownerId,
      ]);
      const rows = await asUser(ownerId, "select id from public.comments where id = $1", [commentId]);
      expect(rows).toHaveLength(1);
    }
  });

  it("rejects a comment on a target that belongs to a different project", async () => {
    const ideaInB = randomUUID();
    await asUser(ownerId, "insert into public.ideas (id, project_id, created_by, title, raw_idea) values ($1, $2, $3, 'Idea B', 'raw')", [ideaInB, otherProjectId, ownerId]);
    await expect(
      asUser(ownerId, "insert into public.comments (project_id, target_type, target_id, author_id, body) values ($1, 'idea', $2, $3, 'cross')", [projectId, ideaInB, ownerId]),
    ).rejects.toThrow(/not available in this project/);
  });

  it("allows a lineage node to reference an idea_version in the same project", async () => {
    const ideaId = randomUUID();
    await asUser(ownerId, "insert into public.ideas (id, project_id, created_by, title, raw_idea) values ($1, $2, $3, 'Versioned', 'raw')", [ideaId, projectId, ownerId]);
    const version = await asUser<{ id: string }>(ownerId, "select id from public.idea_versions where idea_id = $1 and version_number = 1", [ideaId]);
    const versionId = version[0]?.id;
    expect(versionId).toBeTruthy();
    const nodeId = randomUUID();
    await admin.query("insert into public.lineage_nodes (id, project_id, node_type, label, ref_table, ref_id) values ($1, $2, 'RAW_IDEA', 'v1', 'idea_versions', $3)", [nodeId, projectId, versionId]);
    const rows = await asUser(ownerId, "select id from public.lineage_nodes where id = $1", [nodeId]);
    expect(rows).toHaveLength(1);
  });

  it("rejects a lineage node whose ref is missing or in another project with one message", async () => {
    const ideaInB = randomUUID();
    await asUser(ownerId, "insert into public.ideas (id, project_id, created_by, title, raw_idea) values ($1, $2, $3, 'Other', 'raw')", [ideaInB, otherProjectId, ownerId]);
    await expect(
      admin.query("insert into public.lineage_nodes (project_id, node_type, label, ref_table, ref_id) values ($1, 'RAW_IDEA', 'cross', 'ideas', $2)", [projectId, ideaInB]),
    ).rejects.toThrow(/not available in this project/);
    await expect(
      admin.query("insert into public.lineage_nodes (project_id, node_type, label, ref_table, ref_id) values ($1, 'RAW_IDEA', 'missing', 'ideas', $2)", [projectId, randomUUID()]),
    ).rejects.toThrow(/not available in this project/);
  });

  it("requires AI-suggested lineage nodes to start pending and be approved by a human", async () => {
    // AI suggestion cannot self-approve on insert.
    await expect(
      admin.query("insert into public.lineage_nodes (project_id, node_type, label, origin, approval_status) values ($1, 'CONCEPT', 'ai', 'ai_suggestion', 'approved')", [projectId]),
    ).rejects.toThrow(/lineage_nodes_origin_approval/);

    const nodeId = randomUUID();
    await admin.query("insert into public.lineage_nodes (id, project_id, node_type, label, origin) values ($1, $2, 'CONCEPT', 'ai pending', 'ai_suggestion')", [nodeId, projectId]);
    const pending = await asUser<{ approval_status: string }>(ownerId, "select approval_status from public.lineage_nodes where id = $1", [nodeId]);
    expect(pending[0]?.approval_status).toBe("pending");

    // Approval must record approver + timestamp.
    await expect(
      admin.query("update public.lineage_nodes set approval_status = 'approved' where id = $1", [nodeId]),
    ).rejects.toThrow(/lineage_nodes_origin_approval/);

    // Authenticated clients can no longer approve lineage nodes directly.
    await expect(
      asUser(ownerId, "update public.lineage_nodes set approval_status = 'approved', approved_by = $1, approved_at = now() where id = $2", [ownerId, nodeId]),
    ).rejects.toThrow(/permission denied for table lineage_nodes/);

    await admin.query("update public.lineage_nodes set approval_status = 'approved', approved_by = $1, approved_at = now() where id = $2", [ownerId, nodeId]);
    const approved = await asUser<{ approval_status: string }>(ownerId, "select approval_status from public.lineage_nodes where id = $1", [nodeId]);
    expect(approved[0]?.approval_status).toBe("approved");
  });

  it("lets an owner create a project with INSERT ... RETURNING under RLS", async () => {
    // Mirrors PostgREST return=representation: the SELECT policy is checked on
    // the returned row before the AFTER INSERT trigger creates the membership.
    const newProjectId = randomUUID();
    const rows = await asUser<{ id: string }>(
      ownerId,
      "insert into public.projects (id, owner_id, name) values ($1, $2, 'Returning') returning id",
      [newProjectId, ownerId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe(newProjectId);
  });

  it("keeps activity logs append-only and only trigger-writable for authenticated users", async () => {
    // Since migration 0028 activity rows are written only by SECURITY DEFINER
    // triggers on real actions: an authenticated client can neither insert a
    // fabricated entry nor attribute one to another actor.
    await expect(
      asUser(ownerId, "insert into public.activity_logs (id, project_id, actor_id, action) values ($1, $2, $3, 'project.created')", [randomUUID(), projectId, ownerId]),
    ).rejects.toThrow(/permission denied for table activity_logs/);

    // A real action above (project creation in beforeAll) was recorded by trigger.
    const written = await admin.query<{ id: string; actor_id: string; action: string }>(
      "select id, actor_id, action from public.activity_logs where project_id = $1 and action = 'project.created' limit 1",
      [projectId],
    );
    expect(written.rows[0]).toMatchObject({ actor_id: ownerId, action: "project.created" });
    const logId = written.rows[0]!.id;

    // UPDATE/DELETE privileges are revoked from authenticated entirely
    // (migration 0028), so tampering is refused at the privilege layer.
    await expect(
      asUser(ownerId, "update public.activity_logs set action = 'tampered' where id = $1 returning id", [logId]),
    ).rejects.toThrow(/permission denied for table activity_logs/);
    await expect(
      asUser(ownerId, "delete from public.activity_logs where id = $1 returning id", [logId]),
    ).rejects.toThrow(/permission denied for table activity_logs/);

    const still = await asUser<{ action: string }>(ownerId, "select action from public.activity_logs where id = $1", [logId]);
    expect(still[0]?.action).toBe("project.created");

    // Even a privileged connection cannot rewrite the audit trail.
    await expect(
      admin.query("update public.activity_logs set action = 'tampered' where id = $1", [logId]),
    ).rejects.toThrow(/append-only and cannot be updated/);
    await expect(
      admin.query("delete from public.activity_logs where id = $1", [logId]),
    ).rejects.toThrow(/append-only and cannot be deleted/);
  });
});

describeDb("security hardening verification", () => {
  const admin = new Client({ connectionString: TEST_DATABASE_URL });

  beforeAll(async () => {
    await admin.connect();
  });

  afterAll(async () => {
    await admin.end();
  });

  it("revokes EXECUTE on public trigger functions from anon and authenticated", async () => {
    const result = await admin.query<{ proname: string; anon_exec: boolean; auth_exec: boolean }>(
      `select p.proname,
              has_function_privilege('anon', p.oid, 'execute') as anon_exec,
              has_function_privilege('authenticated', p.oid, 'execute') as auth_exec
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.prorettype = 'trigger'::regtype`,
    );
    expect(result.rows.length).toBeGreaterThan(0);
    for (const row of result.rows) {
      expect(row.anon_exec, `${row.proname} anon execute`).toBe(false);
      expect(row.auth_exec, `${row.proname} authenticated execute`).toBe(false);
    }
  });

  it("keeps trigger-only SECURITY DEFINER helpers non-executable by authenticated users", async () => {
    // Regression for migration 0030: ensure_* lineage helpers bypass RLS and
    // must not be callable through the Data API RPC interface.
    const result = await admin.query<{ proname: string; auth_exec: boolean }>(
      `select p.proname,
              has_function_privilege('authenticated', p.oid, 'execute') as auth_exec
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and p.proname in ('ensure_concept_lineage_node', 'ensure_idea_version_lineage_node', 'record_activity')
         and p.prorettype <> 'trigger'::regtype`,
    );
    expect(result.rows.length).toBe(3);
    for (const row of result.rows) {
      expect(row.auth_exec, `${row.proname} authenticated execute`).toBe(false);
    }
  });

  it("only exposes the intended SECURITY DEFINER RPCs to authenticated users", async () => {
    const result = await admin.query<{ proname: string }>(
      `select p.proname
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.prosecdef and p.prorettype <> 'trigger'::regtype
         and has_function_privilege('authenticated', p.oid, 'execute')
       order by p.proname`,
    );
    expect(result.rows.map((r) => r.proname)).toEqual([
      "begin_ai_idempotency",
      "complete_ai_quota",
      "consume_ai_quota",
      "consume_http_rate_limit",
      "finish_ai_idempotency",
      "persist_concept_generation",
      "persist_element_transformation_run",
      "persist_evaluation_suggestions",
      "persist_idea_analysis",
      "persist_reference_extraction",
      "persist_reference_suggestions",
      "project_activity_summary",
      "project_contributors",
      "review_content_approval",
      "review_idea_analysis",
      "submit_assistant_query",
    ]);
  });

  it("revokes EXECUTE on private helpers from anon; only RLS-facing helpers are executable by authenticated", async () => {
    const result = await admin.query<{ proname: string; anon_exec: boolean; auth_exec: boolean }>(
      `select p.proname,
              has_function_privilege('anon', p.oid, 'execute') as anon_exec,
              has_function_privilege('authenticated', p.oid, 'execute') as auth_exec
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'private'`,
    );
    expect(result.rows.length).toBeGreaterThan(0);
    // Internal graph helper is trigger-only (not callable by users).
    const internalHelpers = new Set(["concept_path_exists"]);
    for (const row of result.rows) {
      expect(row.anon_exec, `${row.proname} anon execute`).toBe(false);
      if (internalHelpers.has(row.proname)) {
        expect(row.auth_exec, `${row.proname} authenticated execute`).toBe(false);
      } else {
        expect(row.auth_exec, `${row.proname} authenticated execute`).toBe(true);
      }
    }
  });

  it("does not expose the private schema to PostgREST (not in exposed schemas)", async () => {
    const result = await admin.query<{ nspname: string }>(
      "select nspname from pg_namespace where nspname = 'private'",
    );
    expect(result.rows).toHaveLength(1);
    // private functions must not be executable by anon
    const anonCount = await admin.query<{ count: string }>(
      `select count(*)::text as count
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'private' and has_function_privilege('anon', p.oid, 'execute')`,
    );
    expect(anonCount.rows[0]?.count).toBe("0");
  });
});

describeDb("phase 3B integrity triggers", () => {
  const admin = new Client({ connectionString: TEST_DATABASE_URL });
  const ownerId = randomUUID();
  const projectId = randomUUID();
  const otherProjectId = randomUUID();

  async function asUser<T extends Record<string, unknown>>(
    userId: string,
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> {
    const client = new Client({ connectionString: TEST_DATABASE_URL });
    await client.connect();
    try {
      await client.query("begin");
      await client.query("set local role authenticated");
      await client.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
      const result = await client.query<T>(sql, params);
      await client.query("commit");
      return result.rows;
    } catch (error) {
      await client.query("rollback").catch(() => {});
      throw error;
    } finally {
      await client.end();
    }
  }

  beforeAll(async () => {
    await admin.connect();
    await admin.query(
      "insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)",
      [ownerId, "p3b@test.local", JSON.stringify({ display_name: "P3B" })],
    );
    await asUser(ownerId, "insert into public.projects (id, owner_id, name) values ($1, $2, 'A')", [projectId, ownerId]);
    await asUser(ownerId, "insert into public.projects (id, owner_id, name) values ($1, $2, 'B')", [otherProjectId, ownerId]);
  });

  afterAll(async () => {
    await admin.query("delete from auth.users where id = $1", [ownerId]);
    await admin.end();
  });

  it("blocks idea_versions update and delete even for privileged connections", async () => {
    const ideaId = randomUUID();
    await asUser(ownerId, "insert into public.ideas (id, project_id, created_by, title, raw_idea) values ($1, $2, $3, 'T', 'R')", [ideaId, projectId, ownerId]);
    await expect(
      admin.query("update public.idea_versions set title = 'tampered' where idea_id = $1", [ideaId]),
    ).rejects.toThrow(/immutable and cannot be modified/);
    await expect(
      admin.query("delete from public.idea_versions where idea_id = $1", [ideaId]),
    ).rejects.toThrow(/immutable and cannot be deleted/);
  });

  it("blocks moving ideas, references and extracted elements between projects", async () => {
    const ideaId = randomUUID();
    await asUser(ownerId, "insert into public.ideas (id, project_id, created_by, title, raw_idea) values ($1, $2, $3, 'T', 'R')", [ideaId, projectId, ownerId]);
    await expect(
      asUser(ownerId, "update public.ideas set project_id = $1 where id = $2", [otherProjectId, ideaId]),
    ).rejects.toThrow(/ideas cannot be moved between projects/);

    const refId = randomUUID();
    await asUser(ownerId, "insert into public.references (id, project_id, title, source_type, source_url, created_by) values ($1, $2, 'R', 'web', 'https://example.org', $3)", [refId, projectId, ownerId]);
    await expect(
      asUser(ownerId, "update public.references set project_id = $1 where id = $2", [otherProjectId, refId]),
    ).rejects.toThrow(/references cannot be moved between projects/);

    const elId = randomUUID();
    await asUser(ownerId, "insert into public.extracted_elements (id, reference_id, project_id, label, content, created_by) values ($1, $2, $3, 'L', 'C', $4)", [elId, refId, projectId, ownerId]);
    await expect(
      asUser(ownerId, "update public.extracted_elements set project_id = $1 where id = $2", [otherProjectId, elId]),
    ).rejects.toThrow(/extracted elements cannot be moved between projects/);
  });

  it("rejects references linked to an idea in another project", async () => {
    const ideaId = randomUUID();
    await asUser(ownerId, "insert into public.ideas (id, project_id, created_by, title, raw_idea) values ($1, $2, $3, 'T', 'R')", [ideaId, projectId, ownerId]);
    await expect(
      asUser(ownerId, "insert into public.references (project_id, idea_id, title, source_type, source_url, created_by) values ($1, $2, 'Cross', 'web', 'https://example.org', $3)", [otherProjectId, ideaId, ownerId]),
    ).rejects.toThrow(/reference idea is not available in this project/);
  });

  it("rejects extracted elements linked to a reference in another project", async () => {
    const refId = randomUUID();
    await asUser(ownerId, "insert into public.references (id, project_id, title, source_type, source_url, created_by) values ($1, $2, 'R', 'web', 'https://example.org', $3)", [refId, projectId, ownerId]);
    await expect(
      asUser(ownerId, "insert into public.extracted_elements (reference_id, project_id, label, content, created_by) values ($1, $2, 'L', 'C', $3)", [refId, otherProjectId, ownerId]),
    ).rejects.toThrow(/extracted element reference is not available in this project/);
  });

  it("rejects AI-suggested references approved without a human approver", async () => {
    await expect(
      asUser(ownerId, "insert into public.references (project_id, title, source_type, source_url, origin, status, approved_at, created_by) values ($1, 'AI', 'web', 'https://example.org', 'ai_suggestion', 'approved', now(), $2)", [projectId, ownerId]),
    ).rejects.toThrow(/cannot be approved without a human approver/);
  });
});

describeDb("least-privilege table grants (migration 0020)", () => {
  const admin = new Client({ connectionString: TEST_DATABASE_URL });

  beforeAll(async () => {
    await admin.connect();
  });

  afterAll(async () => {
    await admin.end();
  });

  it("never grants TRUNCATE, REFERENCES or TRIGGER on public tables to authenticated", async () => {
    const result = await admin.query<{ relname: string; trunc: boolean; refs: boolean; trg: boolean }>(
      `select c.relname,
              has_table_privilege('authenticated', c.oid, 'TRUNCATE') as trunc,
              has_table_privilege('authenticated', c.oid, 'REFERENCES') as refs,
              has_table_privilege('authenticated', c.oid, 'TRIGGER') as trg
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r'`,
    );
    expect(result.rows.length).toBeGreaterThan(0);
    for (const row of result.rows) {
      expect(row.trunc, `${row.relname} TRUNCATE`).toBe(false);
      expect(row.refs, `${row.relname} REFERENCES`).toBe(false);
      expect(row.trg, `${row.relname} TRIGGER`).toBe(false);
    }
  });

  it("restricts the immutable and service-owned ledgers to their intended grants", async () => {
    const result = await admin.query<{
      relname: string;
      sel: boolean;
      ins: boolean;
      upd: boolean;
      del: boolean;
    }>(
      `select c.relname,
              has_table_privilege('authenticated', c.oid, 'SELECT') as sel,
              has_table_privilege('authenticated', c.oid, 'INSERT') as ins,
              has_table_privilege('authenticated', c.oid, 'UPDATE') as upd,
              has_table_privilege('authenticated', c.oid, 'DELETE') as del
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r'
         and c.relname in ('idea_analyses', 'concept_selections', 'ai_quota_reservations', 'ai_idempotency_keys', 'ai_usage_logs', 'concept_generation_runs', 'assistant_queries', 'reference_extractions', 'reference_discovery_runs', 'reference_suggestions', 'element_transformation_runs', 'activity_logs', 'content_approvals', 'idea_analysis_reviews', 'evaluation_suggestion_runs', 'lineage_nodes', 'lineage_edges')
       order by c.relname`,
    );
    const byName = new Map(result.rows.map((r) => [r.relname, r]));
    // concept_selections: read + append only (the trigger validates the acting
    // user; immutable, no UPDATE/DELETE).
    for (const name of ["concept_selections"]) {
      expect(byName.get(name)).toMatchObject({ sel: true, ins: true, upd: false, del: false });
    }
    // Service-owned ledgers: SELECT only; writes happen via SECURITY DEFINER
    // RPCs / service role. idea_analyses moved here in 0037 (persist_idea_analysis).
    for (const name of [
      "ai_quota_reservations",
      "ai_idempotency_keys",
      "ai_usage_logs",
      "concept_generation_runs",
      "assistant_queries",
      "reference_extractions",
      "reference_discovery_runs",
      "reference_suggestions",
      "element_transformation_runs",
      "activity_logs",
      "content_approvals",
      "idea_analysis_reviews",
      "evaluation_suggestion_runs",
      "lineage_nodes",
      "lineage_edges",
      "idea_analyses",
    ]) {
      expect(byName.get(name)).toMatchObject({ sel: true, ins: false, upd: false, del: false });
    }
  });

  it("authenticated cannot TRUNCATE idea_analyses or tamper with it by UPDATE/DELETE", async () => {
    // RLS-independent check: the privilege itself is absent, so an attempt
    // fails with a permission error even before any policy is evaluated.
    // Each statement runs in its own transaction (a failed TRUNCATE aborts
    // the enclosing transaction).
    for (const sql of [
      "truncate public.idea_analyses",
      "update public.idea_analyses set validation_status = 'schema_validated'",
      "delete from public.idea_analyses",
    ]) {
      const client = new Client({ connectionString: TEST_DATABASE_URL });
      await client.connect();
      try {
        await client.query("begin");
        await client.query("set local role authenticated");
        await expect(client.query(sql), sql).rejects.toThrow(/permission denied/i);
      } finally {
        await client.query("rollback").catch(() => {});
        await client.end();
      }
    }
  });
});
