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
 * Phase RC audit follow-up (migration 0040) — decision provenance and
 * server-assigned timestamps.
 *
 * Rollback-only probes against the 39-migration database confirmed these
 * holes; the tests below pin each one closed and keep legitimate human
 * workflows working:
 *  - direct INSERT of already-decided references / evidence / assumptions;
 *  - backdated or future-dated decision timestamps;
 *  - decision re-attribution and silent un-approval by clearing the actor;
 *  - verified evidence re-linking without invalidating verification;
 *  - stale lineage/activity after invalidation on non-status columns;
 *  - AI generation metadata on human content and mutable suggestion links;
 *  - user-writable record creation / decision / generation timestamps;
 *  - unvalidated input_sources in the persist_concept_generation RPC.
 */

const REQUIRE_DB = process.env.KARSAVENA_REQUIRE_DB === "1";

await requireApiPrerequisites();
const available = await apiAvailable();
const describeApi = REQUIRE_DB ? describe : describe.skipIf(!available);

describeApi("RC audit follow-up — decision provenance & server timestamps (migration 0040)", () => {
  let client: ApiClient;
  let admin: Awaited<ReturnType<typeof createAdminClient>>;
  const createdEmails: string[] = [];

  const api = <T = unknown>(jar: TestUser["jar"] | null, method: string, path: string, body?: unknown) =>
    client.api<T>(jar, method, path, body);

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
      await c.query("select set_config('request.jwt.claims', json_build_object('sub', $1::text)::text, true)", [userId]);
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

  async function registerUser(label: string): Promise<TestUser> {
    return registerTestUser(client, label, createdEmails);
  }

  async function createProject(owner: TestUser, name = "Decision Provenance Project"): Promise<string> {
    const res = await api<{ data: { id: string } }>(owner.jar, "POST", "/api/projects", { name });
    expect(res.status).toBe(201);
    return res.body.data.id;
  }

  async function createReference(owner: TestUser, projectId: string, title = "Provenance reference"): Promise<string> {
    const res = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/references`, {
      title,
      sourceType: "web",
      sourceUrl: "https://example.org/provenance",
    });
    expect(res.status).toBe(201);
    return res.body.data.id;
  }

  async function createEvidence(owner: TestUser, projectId: string, extra: Record<string, unknown> = {}): Promise<string> {
    const res = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/evidence`, {
      title: "Measurement",
      description: "Measured output",
      provenance: "Lab notebook #9",
      evidenceType: "measurement",
      ...extra,
    });
    expect(res.status).toBe(201);
    return res.body.data.id;
  }

  async function createAssumption(owner: TestUser, projectId: string): Promise<string> {
    const res = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/assumptions`, {
      statement: "Users charge devices outdoors",
    });
    expect(res.status).toBe(201);
    return res.body.data.id;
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

  it("blocks direct INSERT of already-decided references, evidence and assumptions (session and admin)", async () => {
    const owner = await registerUser("dp-insert-owner");
    const projectId = await createProject(owner);

    // Session inserts must start in the initial state.
    await expect(
      asAuthenticated(
        owner.id,
        "insert into public.references (project_id, created_by, title, source_type, source_url, status, origin, approved_by, approved_at) values ($1, $2, 'R', 'web', 'https://example.org/r', 'approved', 'human', $2, now())",
        [projectId, owner.id],
      ),
    ).rejects.toThrow(/references must start unapproved/);
    await expect(
      asAuthenticated(
        owner.id,
        "insert into public.references (project_id, created_by, title, source_type, source_url, status, origin) values ($1, $2, 'R', 'web', 'https://example.org/r', 'rejected', 'human')",
        [projectId, owner.id],
      ),
    ).rejects.toThrow(/references must start unapproved/);
    await expect(
      asAuthenticated(
        owner.id,
        "insert into public.evidence_records (project_id, collected_by, evidence_type, title, description, provenance, verification_status, verified_by, verified_at) values ($1, $2, 'other', 'E', 'D', 'P', 'verified', $2, now())",
        [projectId, owner.id],
      ),
    ).rejects.toThrow(/evidence must start unverified/);
    await expect(
      asAuthenticated(
        owner.id,
        "insert into public.evidence_records (project_id, collected_by, evidence_type, title, description, provenance, verification_status) values ($1, $2, 'other', 'E', 'D', 'P', 'disputed')",
        [projectId, owner.id],
      ),
    ).rejects.toThrow(/evidence must start unverified/);
    await expect(
      asAuthenticated(
        owner.id,
        "insert into public.assumptions (project_id, created_by, statement, origin, status, validation_rationale, validated_by, validated_at) values ($1, $2, 'A', 'human', 'supported', 'r', $2, now())",
        [projectId, owner.id],
      ),
    ).rejects.toThrow(/assumptions must start unverified/);
    await expect(
      asAuthenticated(
        owner.id,
        "insert into public.assumptions (project_id, created_by, statement, origin, status, validation_rationale, validated_by, validated_at) values ($1, $2, 'A', 'human', 'refuted', 'r', $2, now())",
        [projectId, owner.id],
      ),
    ).rejects.toThrow(/assumptions must start unverified/);

    // The privileged (admin) connection is held to the same invariant.
    await expect(
      admin.query(
        "insert into public.references (project_id, created_by, title, source_type, source_url, status, origin, approved_by, approved_at) values ($1, $2, 'R', 'web', 'https://example.org/r', 'approved', 'human', $2, now())",
        [projectId, owner.id],
      ),
    ).rejects.toThrow(/references must start unapproved/);
    await expect(
      admin.query(
        "insert into public.evidence_records (project_id, collected_by, evidence_type, title, description, provenance, verification_status, verified_by, verified_at) values ($1, $2, 'other', 'E', 'D', 'P', 'verified', $2, now())",
        [projectId, owner.id],
      ),
    ).rejects.toThrow(/evidence must start unverified/);
    await expect(
      admin.query(
        "insert into public.assumptions (project_id, created_by, statement, origin, status, validation_rationale, validated_by, validated_at) values ($1, $2, 'A', 'human', 'supported', 'r', $2, now())",
        [projectId, owner.id],
      ),
    ).rejects.toThrow(/assumptions must start unverified/);

    // The legitimate initial-state inserts and decision endpoints still work.
    const referenceId = await createReference(owner, projectId);
    expect((await api(owner.jar, "POST", `/api/references/${referenceId}/decision`, { decision: "approve" })).status).toBe(200);
    const evidenceId = await createEvidence(owner, projectId);
    expect((await api(owner.jar, "POST", `/api/evidence/${evidenceId}/decision`, { decision: "verify" })).status).toBe(200);
    const assumptionId = await createAssumption(owner, projectId);
    expect(
      (
        await api(owner.jar, "POST", `/api/assumptions/${assumptionId}/validation`, {
          status: "supported",
          rationale: "Confirmed by field test",
        })
      ).status,
    ).toBe(200);
  }, 60000);

  it("blocks decision re-attribution, silent un-approval and backdated decision timestamps", async () => {
    const owner = await registerUser("dp-guard-owner");
    const editor = await registerUser("dp-guard-editor");
    const projectId = await createProject(owner);
    expect((await api(owner.jar, "POST", `/api/projects/${projectId}/members`, { userId: editor.id, role: "editor" })).status).toBe(201);

    const referenceId = await createReference(owner, projectId);
    const evidenceId = await createEvidence(owner, projectId);
    const assumptionId = await createAssumption(owner, projectId);
    expect((await api(owner.jar, "POST", `/api/references/${referenceId}/decision`, { decision: "approve" })).status).toBe(200);
    expect((await api(owner.jar, "POST", `/api/evidence/${evidenceId}/decision`, { decision: "verify" })).status).toBe(200);
    expect(
      (
        await api(owner.jar, "POST", `/api/assumptions/${assumptionId}/validation`, {
          status: "supported",
          rationale: "Confirmed",
        })
      ).status,
    ).toBe(200);

    // A second editor cannot reassign the recorded decision actor.
    await expect(
      asAuthenticated(editor.id, "update public.references set approved_by = $1 where id = $2", [editor.id, referenceId]),
    ).rejects.toThrow(/reference approver cannot be reassigned/);
    await expect(
      asAuthenticated(editor.id, "update public.evidence_records set verified_by = $1 where id = $2", [editor.id, evidenceId]),
    ).rejects.toThrow(/evidence verifier cannot be reassigned/);
    await expect(
      asAuthenticated(editor.id, "update public.assumptions set validated_by = $1 where id = $2", [editor.id, assumptionId]),
    ).rejects.toThrow(/assumption validator cannot be reassigned/);

    // Clearing the actor (as long as the profile still exists) is refused.
    await expect(
      asAuthenticated(owner.id, "update public.references set approved_by = null where id = $1", [referenceId]),
    ).rejects.toThrow(/reference approval must be recorded through the decision workflow/);
    await expect(
      asAuthenticated(owner.id, "update public.evidence_records set verified_by = null where id = $1", [evidenceId]),
    ).rejects.toThrow(/evidence verification must be recorded through the evidence decision workflow/);
    await expect(
      asAuthenticated(owner.id, "update public.assumptions set validated_by = null where id = $1", [assumptionId]),
    ).rejects.toThrow(/assumption validation must be recorded through the validation workflow/);

    // A bare status change cannot un-approve an approved reference.
    await expect(
      asAuthenticated(owner.id, "update public.references set status = 'suggested' where id = $1", [referenceId]),
    ).rejects.toThrow(/reference approval can only be invalidated by editing its content or recording a decision/);

    // Backdated / future decision timestamps supplied by a session are
    // ignored: the database clock is recorded.
    const before = Date.now();
    const refApproved = await asAuthenticated<{ approved_at: string }>(
      owner.id,
      "update public.references set status = 'approved', approved_by = $1, approved_at = '2001-01-01T00:00:00Z' where id = $2 returning approved_at",
      [owner.id, referenceId],
    );
    expect(new Date(refApproved[0]!.approved_at).getTime()).toBeGreaterThanOrEqual(before - 5000);
    const evVerified = await asAuthenticated<{ verified_at: string }>(
      owner.id,
      "update public.evidence_records set verification_status = 'verified', verified_by = $1, verified_at = '2099-01-01T00:00:00Z' where id = $2 returning verified_at",
      [owner.id, evidenceId],
    );
    expect(new Date(evVerified[0]!.verified_at).getTime()).toBeLessThanOrEqual(Date.now() + 60000);
    const asmValidated = await asAuthenticated<{ validated_at: string }>(
      owner.id,
      "update public.assumptions set status = 'supported', validated_by = $1, validated_at = '2001-01-01T00:00:00Z', validation_rationale = 'r' where id = $2 returning validated_at",
      [owner.id, assumptionId],
    );
    expect(new Date(asmValidated[0]!.validated_at).getTime()).toBeGreaterThanOrEqual(before - 5000);

    // Legitimate reset/reject then a new decision still works.
    expect((await api(owner.jar, "POST", `/api/references/${referenceId}/decision`, { decision: "reject" })).status).toBe(200);
    expect((await api(owner.jar, "POST", `/api/references/${referenceId}/decision`, { decision: "approve" })).status).toBe(200);
    expect((await api(owner.jar, "POST", `/api/evidence/${evidenceId}/decision`, { decision: "reset" })).status).toBe(200);
    expect((await api(owner.jar, "POST", `/api/evidence/${evidenceId}/decision`, { decision: "verify" })).status).toBe(200);
    expect((await api(owner.jar, "POST", `/api/assumptions/${assumptionId}/validation`, { status: "unverified" })).status).toBe(200);
    expect(
      (
        await api(owner.jar, "POST", `/api/assumptions/${assumptionId}/validation`, {
          status: "supported",
          rationale: "Re-confirmed",
        })
      ).status,
    ).toBe(200);
  }, 60000);

  it("re-linking verified evidence invalidates verification, moves the lineage edge and refuses to unverify the last verified fact evidence", async () => {
    const owner = await registerUser("dp-relink-owner");
    const projectId = await createProject(owner);

    const evalA = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/evaluations`, {
      title: "Eval A",
      content: "Evaluation A",
      evaluationType: "feasibility",
      dataClassification: "user_provided",
    });
    const evalB = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/evaluations`, {
      title: "Eval B",
      content: "Evaluation B",
      evaluationType: "feasibility",
      dataClassification: "user_provided",
    });
    expect(evalA.status).toBe(201);
    expect(evalB.status).toBe(201);
    const evalAId = evalA.body.data.id;
    const evalBId = evalB.body.data.id;

    const evidenceId = await createEvidence(owner, projectId, { evaluationId: evalAId });
    expect((await api(owner.jar, "POST", `/api/evidence/${evidenceId}/decision`, { decision: "verify" })).status).toBe(200);

    // Directly moving verified evidence to another evaluation invalidates the
    // verification and moves the VALIDATED_BY lineage edge.
    const moved = await asAuthenticated<{ verification_status: string; verified_by: string | null }>(
      owner.id,
      "update public.evidence_records set evaluation_id = $1 where id = $2 returning verification_status, verified_by",
      [evalBId, evidenceId],
    );
    expect(moved[0]).toMatchObject({ verification_status: "unverified", verified_by: null });

    const evNode = await admin.query<{ id: string; metadata: { verification_status: string; evaluation_id: string } }>(
      "select id, metadata from public.lineage_nodes where project_id = $1 and ref_table = 'evidence_records' and ref_id = $2",
      [projectId, evidenceId],
    );
    expect(evNode.rows[0]!.metadata.verification_status).toBe("unverified");
    expect(evNode.rows[0]!.metadata.evaluation_id).toBe(evalBId);

    const evalBNodes = await admin.query<{ id: string }>(
      "select id from public.lineage_nodes where project_id = $1 and ref_table = 'evaluations' and ref_id = $2",
      [projectId, evalBId],
    );
    const evalANodes = await admin.query<{ id: string }>(
      "select id from public.lineage_nodes where project_id = $1 and ref_table = 'evaluations' and ref_id = $2",
      [projectId, evalAId],
    );
    const edges = await admin.query<{ source_node_id: string }>(
      "select source_node_id from public.lineage_edges where project_id = $1 and edge_type = 'VALIDATED_BY' and target_node_id = $2",
      [projectId, evNode.rows[0]!.id],
    );
    expect(edges.rows.map((e) => e.source_node_id)).toEqual([evalBNodes.rows[0]!.id]);
    expect(edges.rows.some((e) => e.source_node_id === evalANodes.rows[0]!.id)).toBe(false);

    // Editing the substance of a verified evidence record still invalidates
    // and syncs node metadata + activity.
    expect((await api(owner.jar, "POST", `/api/evidence/${evidenceId}/decision`, { decision: "verify" })).status).toBe(200);
    const patched = await api<{ data: { verificationStatus: string; description: string } }>(
      owner.jar,
      "PATCH",
      `/api/evidence/${evidenceId}`,
      { description: "Changed after verification" },
    );
    expect(patched.status).toBe(200);
    expect(patched.body.data.verificationStatus).toBe("unverified");
    const nodeAfterEdit = await admin.query<{ metadata: { verification_status: string } }>(
      "select metadata from public.lineage_nodes where project_id = $1 and ref_table = 'evidence_records' and ref_id = $2",
      [projectId, evidenceId],
    );
    expect(nodeAfterEdit.rows[0]!.metadata.verification_status).toBe("unverified");
    const evActivity = await admin.query<{ metadata: { new_status: string } }>(
      "select metadata from public.activity_logs where project_id = $1 and action = 'evidence.verification_changed' order by created_at desc limit 1",
      [projectId],
    );
    expect(evActivity.rows[0]?.metadata.new_status).toBe("unverified");

    // The last verified evidence of a verified_fact evaluation cannot be
    // unlinked by re-linking it to another evaluation.
    const factEval = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/evaluations`, {
      title: "Fact",
      content: "Verified fact evaluation",
      evaluationType: "feasibility",
      dataClassification: "user_provided",
    });
    const factEvalId = factEval.body.data.id;
    const factEvidenceId = await createEvidence(owner, projectId, { evaluationId: factEvalId });
    expect((await api(owner.jar, "POST", `/api/evidence/${factEvidenceId}/decision`, { decision: "verify" })).status).toBe(200);
    expect(
      (await api(owner.jar, "PATCH", `/api/evaluations/${factEvalId}`, { dataClassification: "verified_fact" })).status,
    ).toBe(200);
    await expect(
      asAuthenticated(owner.id, "update public.evidence_records set evaluation_id = $1 where id = $2", [evalAId, factEvidenceId]),
    ).rejects.toThrow(/cannot unverify the last verified evidence of a verified_fact evaluation/);
  }, 60000);

  it("syncs reference and assumption activity/lineage after invalidation edits", async () => {
    const owner = await registerUser("dp-sync-owner");
    const projectId = await createProject(owner);
    const referenceId = await createReference(owner, projectId);
    expect((await api(owner.jar, "POST", `/api/references/${referenceId}/decision`, { decision: "approve" })).status).toBe(200);
    expect((await api(owner.jar, "POST", `/api/projects/${projectId}/evaluations`, {
      title: "E",
      content: "C",
      evaluationType: "feasibility",
      dataClassification: "user_provided",
    })).status).toBe(201);

    // Editing the summary (a column outside the old status-only AFTER trigger)
    // invalidates the approval and records activity.
    const edited = await api<{ data: { status: string; approvedBy: string | null; summary: string } }>(
      owner.jar,
      "PATCH",
      `/api/references/${referenceId}`,
      { summary: "Rewritten summary after approval" },
    );
    expect(edited.status).toBe(200);
    expect(edited.body.data).toMatchObject({ status: "suggested", approvedBy: null });
    const refActivity = await admin.query<{ actor_id: string; metadata: { old_status: string; new_status: string } }>(
      "select actor_id, metadata from public.activity_logs where project_id = $1 and action = 'reference.decision_changed' order by created_at desc limit 1",
      [projectId],
    );
    expect(refActivity.rows[0]?.metadata).toMatchObject({ old_status: "approved", new_status: "suggested" });
    expect(refActivity.rows[0]?.actor_id).toBe(owner.id);

    const assumptionId = await createAssumption(owner, projectId);
    expect(
      (
        await api(owner.jar, "POST", `/api/assumptions/${assumptionId}/validation`, {
          status: "supported",
          rationale: "Backed by test",
        })
      ).status,
    ).toBe(200);
    const asmEdited = await api<{ data: { status: string } }>(owner.jar, "PATCH", `/api/assumptions/${assumptionId}`, {
      statement: "Edited statement after validation",
    });
    expect(asmEdited.status).toBe(200);
    expect(asmEdited.body.data.status).toBe("unverified");
    const asmActivity = await admin.query<{ metadata: { old_status: string; new_status: string } }>(
      "select metadata from public.activity_logs where project_id = $1 and action = 'assumption.validation_changed' order by created_at desc limit 1",
      [projectId],
    );
    expect(asmActivity.rows[0]?.metadata).toMatchObject({ old_status: "supported", new_status: "unverified" });
  }, 60000);

  it("rejects AI metadata on human content, immutable suggestion links and writable server timestamps", async () => {
    const owner = await registerUser("dp-meta-owner");
    const projectId = await createProject(owner);
    const ideaIdRes = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/ideas`, {
      title: "Meta idea",
      rawIdea: "An idea for provenance tests",
    });
    const ideaId = ideaIdRes.body.data.id;
    const referenceId = await createReference(owner, projectId);

    // AI generation metadata on human-origin content.
    await expect(
      asAuthenticated(
        owner.id,
        "insert into public.concepts (project_id, idea_id, created_by, title, description, status, origin, generation_model) values ($1, $2, $3, 'C', 'd', 'draft', 'human', 'forged-model')",
        [projectId, ideaId, owner.id],
      ),
    ).rejects.toThrow(/human concepts must not carry AI generation metadata/);

    // A human extracted element cannot link an AI extraction run.
    const rg = crypto.randomUUID();
    await admin.query(
      "insert into public.ai_usage_logs (user_id, project_id, feature_name, model_id, request_status, request_group_id) values ($1, $2, 'reference_extraction', 'mock/balanced', 'success', $3)",
      [owner.id, projectId, rg],
    );
    const run = await admin.query<{ id: string }>(
      "insert into public.reference_extractions (project_id, reference_id, created_by, prompt_id, prompt_version, model_id, request_group_id, input_source, input_snapshot, extracted_count, rejected_count, output) values ($1, $2, $3, 'p', '1', 'mock/balanced', $4, 'reference_summary', '{}', 0, 0, '{}'::jsonb) returning id",
      [projectId, referenceId, owner.id, rg],
    );
    await expect(
      asAuthenticated(
        owner.id,
        "insert into public.extracted_elements (reference_id, project_id, created_by, label, content, origin, extraction_run_id) values ($1, $2, $3, 'L', 'C', 'human', $4)",
        [referenceId, projectId, owner.id, run.rows[0]!.id],
      ),
    ).rejects.toThrow(/human extracted elements must not carry AI extraction metadata/);

    // Manual blueprint metadata and user_provided evaluation source_model.
    await expect(
      asAuthenticated(
        owner.id,
        "insert into public.blueprints (project_id, title, generation_type, content, created_by, generation_model) values ($1, 'B', 'manual', '{}'::jsonb, $2, 'forged-model')",
        [projectId, owner.id],
      ),
    ).rejects.toThrow(/manual blueprints must not carry AI generation metadata/);
    await expect(
      asAuthenticated(
        owner.id,
        "insert into public.blueprints (project_id, title, generation_type, content, created_by, corrected) values ($1, 'B', 'manual', '{}'::jsonb, $2, true)",
        [projectId, owner.id],
      ),
    ).rejects.toThrow(/manual blueprints must not carry AI generation metadata/);
    await expect(
      asAuthenticated(
        owner.id,
        "insert into public.evaluations (project_id, created_by, evaluation_type, data_classification, title, content, source_model) values ($1, $2, 'feasibility', 'user_provided', 'E', 'C', 'forged-model')",
        [projectId, owner.id],
      ),
    ).rejects.toThrow(/only AI prediction evaluations may carry a source model/);

    // Reference source-suggestion provenance: human references cannot link a
    // suggestion, and an AI-suggestion link is immutable.
    const discRun = await admin.query<{ id: string }>(
      "insert into public.reference_discovery_runs (project_id, created_by, prompt_id, prompt_version, model_id, input_snapshot, output) values ($1, $2, 'p', '1', 'mock/balanced', '{}', '{}') returning id",
      [projectId, owner.id],
    );
    const suggestion = await admin.query<{ id: string }>(
      "insert into public.reference_suggestions (project_id, discovery_run_id, title, source_type, relevance_explanation, what_to_look_for, output) values ($1, $2, 'S', 'web', 'r', 'w', '{}') returning id",
      [projectId, discRun.rows[0]!.id],
    );
    await expect(
      asAuthenticated(
        owner.id,
        "insert into public.references (project_id, created_by, title, source_type, source_url, origin, source_suggestion_id, status) values ($1, $2, 'Human ref', 'web', 'https://example.org/hr', 'human', $3, 'suggested')",
        [projectId, owner.id, suggestion.rows[0]!.id],
      ),
    ).rejects.toThrow(/human references must not link an AI suggestion/);
    const aiRef = await asAuthenticated<{ id: string }>(
      owner.id,
      "insert into public.references (project_id, created_by, title, source_type, source_url, origin, source_suggestion_id, status) values ($1, $2, 'AI ref', 'web', 'https://example.org/ai', 'ai_suggestion', $3, 'suggested') returning id",
      [projectId, owner.id, suggestion.rows[0]!.id],
    );
    await expect(
      asAuthenticated(owner.id, "update public.references set source_suggestion_id = null where id = $1", [aiRef[0]!.id]),
    ).rejects.toThrow(/reference source suggestion cannot be changed/);

    // Record timestamps: assigned by the database clock on insert, immutable.
    const refInserted = await asAuthenticated<{ id: string; created_at: string }>(
      owner.id,
      "insert into public.references (project_id, created_by, title, source_type, source_url, created_at) values ($1, $2, 'T', 'web', 'https://example.org/t', '2001-01-01T00:00:00Z') returning id, created_at",
      [projectId, owner.id],
    );
    expect(new Date(refInserted[0]!.created_at).getFullYear()).toBeGreaterThan(2020);
    await expect(
      asAuthenticated(owner.id, "update public.references set created_at = '2001-01-01T00:00:00Z' where id = $1", [refInserted[0]!.id]),
    ).rejects.toThrow(/record creation timestamp cannot be changed/);

    const conceptId = await admin.query<{ id: string }>(
      "insert into public.concepts (project_id, idea_id, created_by, title, description, status, origin) values ($1, $2, $3, 'C2', 'd', 'draft', 'human') returning id",
      [projectId, ideaId, owner.id],
    );
    const decision = await asAuthenticated<{ id: string; decided_at: string }>(
      owner.id,
      "insert into public.decisions (project_id, concept_id, decided_by, title, rationale, decided_at) values ($1, $2, $3, 'Decide', 'why', '2001-01-01T00:00:00Z') returning id, decided_at",
      [projectId, conceptId.rows[0]!.id, owner.id],
    );
    expect(new Date(decision[0]!.decided_at).getFullYear()).toBeGreaterThan(2020);
    await expect(
      asAuthenticated(owner.id, "update public.decisions set decided_at = '2001-01-01T00:00:00Z' where id = $1", [decision[0]!.id]),
    ).rejects.toThrow(/decision timestamp cannot be changed/);

    const bp = await asAuthenticated<{ id: string; source_generated_at: string }>(
      owner.id,
      "insert into public.blueprints (project_id, title, generation_type, content, created_by, source_generated_at) values ($1, 'B', 'manual', '{}'::jsonb, $2, '2001-01-01T00:00:00Z') returning id, source_generated_at",
      [projectId, owner.id],
    );
    expect(new Date(bp[0]!.source_generated_at).getFullYear()).toBeGreaterThan(2020);
    await expect(
      asAuthenticated(owner.id, "update public.blueprints set source_generated_at = '2001-01-01T00:00:00Z' where id = $1", [bp[0]!.id]),
    ).rejects.toThrow(/blueprints are immutable historical versions|blueprint generation timestamp cannot be changed/);
  }, 60000);

  it("validates concept-generation RPC input_sources against the database", async () => {
    const owner = await registerUser("dp-rpc-owner");
    const projectId = await createProject(owner);
    const ideaRes = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/ideas`, {
      title: "RPC idea",
      rawIdea: "An idea for RPC validation",
    });
    const ideaId = ideaRes.body.data.id;
    const versions = await api<{ data: Array<{ id: string }> }>(owner.jar, "GET", `/api/ideas/${ideaId}/versions`);
    const versionId = versions.body.data[0]!.id;

    const referenceId = await createReference(owner, projectId);
    // Unapproved AI-extracted element (admin insert: provenance trigger does not apply).
    const aiElement = await admin.query<{ id: string }>(
      "insert into public.extracted_elements (reference_id, project_id, created_by, label, content, origin) values ($1, $2, $3, 'AI L', 'AI C', 'ai_suggestion') returning id",
      [referenceId, projectId, owner.id],
    );

    const rg = crypto.randomUUID();
    await admin.query(
      "insert into public.ai_usage_logs (user_id, project_id, feature_name, model_id, request_status, request_group_id) values ($1, $2, 'concept_generation', 'mock/balanced', 'success', $3)",
      [owner.id, projectId, rg],
    );

    const callRpc = (inputSources: Record<string, unknown>) =>
      asAuthenticated(
        owner.id,
        "select * from public.persist_concept_generation($1, $2, $3, 'concepts.generation', '3.0.0', 'mock/balanced', $4, false, $5::jsonb, '{}'::jsonb, $6::jsonb)",
        [projectId, ideaId, versionId, rg, JSON.stringify(inputSources), JSON.stringify([{ title: "T", description: "D" }])],
      );

    // Unknown / wrong-type analysis id.
    await expect(callRpc({ problemAnalysisId: crypto.randomUUID() })).rejects.toThrow(
      /invalid concept generation input source: problem identification analysis/,
    );
    // Unapproved AI-extracted element.
    await expect(callRpc({ elementIds: [aiElement.rows[0]!.id] })).rejects.toThrow(
      /invalid concept generation input source: extracted element/,
    );
    // Input version mismatch.
    await expect(callRpc({ ideaVersionId: crypto.randomUUID() })).rejects.toThrow(
      /concept generation input version does not match the persisted version/,
    );
    // A rejected analysis cannot be smuggled in.
    const rejected = await admin.query<{ id: string }>(
      "insert into public.idea_analyses (project_id, idea_id, idea_version_id, created_by, analysis_type, origin, output, prompt_id, prompt_version, model_id, request_group_id, validation_status, review_status) values ($1, $2, $3, $4, 'problem_identification', 'ai_suggestion', '{}'::jsonb, 'p', '1', 'mock/balanced', $5, 'schema_validated', 'rejected') returning id",
      [projectId, ideaId, versionId, owner.id, crypto.randomUUID()],
    );
    await expect(callRpc({ problemAnalysisId: rejected.rows[0]!.id })).rejects.toThrow(
      /invalid concept generation input source: problem identification analysis/,
    );
    // Valid sources still work.
    const ok = await callRpc({ ideaVersionId: versionId, problemAnalysisId: null, dnaAnalysisId: null, elementIds: [] });
    expect(ok).toHaveLength(1);
  }, 60000);

  it("still reverts reference approval when the approver account is deleted", async () => {
    const owner = await registerUser("dp-del-owner");
    const approver = await registerUser("dp-del-approver");
    const projectId = await createProject(owner);
    expect((await api(owner.jar, "POST", `/api/projects/${projectId}/members`, { userId: approver.id, role: "editor" })).status).toBe(201);
    const referenceId = await createReference(owner, projectId);
    expect((await api(approver.jar, "POST", `/api/references/${referenceId}/decision`, { decision: "approve" })).status).toBe(200);
    await cleanupUsers(admin, [approver.email]);
    const row = await admin.query<{ status: string; approved_by: string | null; approved_at: string | null }>(
      "select status, approved_by, approved_at from public.references where id = $1",
      [referenceId],
    );
    expect(row.rows[0]).toMatchObject({ status: "suggested", approved_by: null, approved_at: null });
  }, 60000);
});
