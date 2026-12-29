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
 * End-to-end API tests for Phase 6 — evaluation & evidence.
 * Real routes → services → RLS/triggers → lineage graph. No AI provider is
 * involved: all evaluation/evidence/assumption records here are human-recorded.
 */

const REQUIRE_DB = process.env.KARSAVENA_REQUIRE_DB === "1";

await requireApiPrerequisites();
const available = await apiAvailable();
const describeApi = REQUIRE_DB ? describe : describe.skipIf(!available);

interface CriterionBody {
  id: string;
  projectId: string;
  name: string;
  description: string | null;
  evaluationType: string | null;
  createdBy: string | null;
}

interface EvaluationBody {
  id: string;
  projectId: string;
  conceptId: string | null;
  ideaId: string | null;
  ideaVersionId: string | null;
  criterionId: string | null;
  evaluationType: string;
  dataClassification: string;
  validationOutcome: string | null;
  title: string;
  content: string;
  score: number | null;
  sourceModel: string | null;
  sourceUrl: string | null;
  createdBy: string | null;
  createdAt: string;
}

interface EvidenceBody {
  id: string;
  projectId: string;
  evaluationId: string | null;
  conceptId: string | null;
  ideaId: string | null;
  evidenceType: string;
  stance: string;
  title: string;
  description: string;
  provenance: string;
  sourceUrl: string | null;
  collectedBy: string | null;
  verificationStatus: string;
  verifiedBy: string | null;
  verifiedAt: string | null;
}

interface AssumptionBody {
  id: string;
  projectId: string;
  ideaId: string | null;
  conceptId: string | null;
  statement: string;
  status: string;
  validationRationale: string | null;
  validatedBy: string | null;
  validatedAt: string | null;
  evidenceId: string | null;
  createdBy: string | null;
}

describeApi("Phase 6 API end-to-end — evaluation, evidence and assumptions", () => {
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

  async function createProject(owner: TestUser, name = "Eval Project"): Promise<string> {
    const result = await api<{ data: { id: string } }>(owner.jar, "POST", "/api/projects", { name });
    expect(result.status).toBe(201);
    return result.body.data.id;
  }

  async function addMember(owner: TestUser, projectId: string, userId: string, role: string) {
    const result = await api(owner.jar, "POST", `/api/projects/${projectId}/members`, { userId, role });
    expect(result.status).toBe(201);
  }

  async function createIdea(owner: TestUser, projectId: string) {
    const result = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/ideas`, {
      title: "Solar backpack",
      rawIdea: "A backpack with solar panels for charging devices outdoors",
    });
    expect(result.status).toBe(201);
    return result.body.data.id;
  }

  async function createConcept(owner: TestUser, projectId: string, ideaId: string, title: string) {
    const result = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/ideas/${ideaId}/concepts`, {
      title,
      description: "A concept description for evaluation testing.",
    });
    expect(result.status).toBe(201);
    return result.body.data.id;
  }

  async function makeCriterion(owner: TestUser, projectId: string, name: string) {
    const result = await api<{ data: CriterionBody }>(
      owner.jar,
      "POST",
      `/api/projects/${projectId}/evaluation-criteria`,
      { name, description: "How well the idea performs", evaluationType: "feasibility" },
    );
    expect(result.status).toBe(201);
    return result.body.data;
  }

  async function makeEvaluation(owner: TestUser, projectId: string, overrides: Record<string, unknown> = {}) {
    return api<{ data: EvaluationBody }>(owner.jar, "POST", `/api/projects/${projectId}/evaluations`, {
      title: "Feasibility review",
      content: "Stored evaluation content",
      evaluationType: "feasibility",
      dataClassification: "user_provided",
      ...overrides,
    });
  }

  async function makeEvidence(owner: TestUser, projectId: string, overrides: Record<string, unknown> = {}) {
    return api<{ data: EvidenceBody }>(owner.jar, "POST", `/api/projects/${projectId}/evidence`, {
      title: "Lab measurement",
      description: "Measured charging output over two hours",
      provenance: "Lab log book entry #12",
      evidenceType: "measurement",
      stance: "supports",
      ...overrides,
    });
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

  it("manages evaluation criteria with role checks and validation", async () => {
    const owner = await registerUser("ev-crit-owner");
    const editor = await registerUser("ev-crit-editor");
    const viewer = await registerUser("ev-crit-viewer");
    const outsider = await registerUser("ev-crit-outsider");
    const projectId = await createProject(owner);
    await addMember(owner, projectId, editor.id, "editor");
    await addMember(owner, projectId, viewer.id, "viewer");

    const criterion = await makeCriterion(owner, projectId, "Feasibility");
    expect(criterion).toMatchObject({
      projectId,
      name: "Feasibility",
      evaluationType: "feasibility",
      createdBy: owner.id,
    });

    // Duplicate name in the same project is a conflict; the same name in
    // another project is fine.
    expect((await api(owner.jar, "POST", `/api/projects/${projectId}/evaluation-criteria`, { name: "Feasibility" })).status).toBe(409);
    const otherProject = await createProject(owner, "Other Eval Project");
    expect((await api(owner.jar, "POST", `/api/projects/${otherProject}/evaluation-criteria`, { name: "Feasibility" })).status).toBe(201);

    expect((await api(viewer.jar, "POST", `/api/projects/${projectId}/evaluation-criteria`, { name: "Risk" })).status).toBe(403);
    expect((await api(outsider.jar, "POST", `/api/projects/${projectId}/evaluation-criteria`, { name: "Risk" })).status).toBe(404);
    expect((await api(outsider.jar, "GET", `/api/projects/${projectId}/evaluation-criteria`)).status).toBe(404);
    expect((await api(owner.jar, "POST", `/api/projects/${projectId}/evaluation-criteria`, { name: "Risk", createdBy: "someone" })).status).toBe(422);
    expect((await api(owner.jar, "POST", `/api/projects/${projectId}/evaluation-criteria`, { name: "  " })).status).toBe(422);
    expect((await api(null, "GET", `/api/projects/${projectId}/evaluation-criteria`)).status).toBe(401);

    // Editor can list and update; viewer can read.
    const list = await api<{ data: CriterionBody[]; meta: { total: number } }>(
      viewer.jar,
      "GET",
      `/api/projects/${projectId}/evaluation-criteria`,
    );
    expect(list.status).toBe(200);
    expect(list.body.meta.total).toBe(1);

    const updated = await api<{ data: CriterionBody }>(
      editor.jar,
      "PATCH",
      `/api/evaluation-criteria/${criterion.id}`,
      { name: "Technical feasibility", description: "Can it be built?" },
    );
    expect(updated.status).toBe(200);
    expect(updated.body.data.name).toBe("Technical feasibility");
    expect((await api(viewer.jar, "PATCH", `/api/evaluation-criteria/${criterion.id}`, { name: "x" })).status).toBe(403);
    expect((await api(outsider.jar, "PATCH", `/api/evaluation-criteria/${criterion.id}`, { name: "x" })).status).toBe(404);

    expect((await api(editor.jar, "DELETE", `/api/evaluation-criteria/${criterion.id}`)).status).toBe(204);
    expect((await api(editor.jar, "DELETE", `/api/evaluation-criteria/${criterion.id}`)).status).toBe(404);
  });

  it("records human evaluations with actor identity, timestamp, classification rules and lineage", async () => {
    const owner = await registerUser("ev-eval-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);
    const conceptId = await createConcept(owner, projectId, ideaId, "Foldable solar backpack");
    const criterion = await makeCriterion(owner, projectId, "Feasibility");

    // Create an evaluation tied to an idea version and concept.
    const versions = await api<{ data: Array<{ id: string }> }>(
      owner.jar,
      "GET",
      `/api/ideas/${ideaId}/versions`,
    );
    expect(versions.status).toBe(200);
    const versionId = versions.body.data[0]!.id;

    const created = await makeEvaluation(owner, projectId, {
      conceptId,
      ideaId,
      ideaVersionId: versionId,
      criterionId: criterion.id,
      score: 82.5,
      validationOutcome: "validated",
    });
    expect(created.status).toBe(201);
    const evaluation = created.body.data;
    expect(evaluation).toMatchObject({
      projectId,
      conceptId,
      ideaId,
      ideaVersionId: versionId,
      criterionId: criterion.id,
      dataClassification: "user_provided",
      sourceModel: null,
      createdBy: owner.id,
      score: 82.5,
      validationOutcome: "validated",
    });
    expect(evaluation.createdAt).toBeTruthy();

    // Verified fact on create is refused (needs verified evidence first).
    const verifiedFactCreate = await makeEvaluation(owner, projectId, { dataClassification: "verified_fact" });
    expect(verifiedFactCreate.status).toBe(422);

    // ai_prediction is not accepted from the human endpoint.
    expect((await makeEvaluation(owner, projectId, { dataClassification: "ai_prediction" })).status).toBe(422);
    // Client-supplied actors / source models are rejected.
    expect((await makeEvaluation(owner, projectId, { createdBy: "someone" })).status).toBe(422);
    expect((await makeEvaluation(owner, projectId, { sourceModel: "vendor/model" })).status).toBe(422);

    // Lineage: an EVALUATION node (human, approved) derived from the concept
    // node, with the concept node auto-created.
    const nodes = await admin.query(
      "select id, node_type, origin, approval_status, ref_table, ref_id, metadata from public.lineage_nodes where project_id = $1 order by node_type",
      [projectId],
    );
    const evalNode = nodes.rows.find((n) => n.node_type === "EVALUATION" && n.ref_id === evaluation.id);
    const conceptNode = nodes.rows.find((n) => n.node_type === "CONCEPT" && n.ref_id === conceptId);
    expect(evalNode).toMatchObject({ origin: "human", approval_status: "approved", ref_table: "evaluations" });
    expect(evalNode.metadata).toMatchObject({
      data_classification: "user_provided",
      concept_id: conceptId,
      idea_version_id: versionId,
    });
    expect(conceptNode).toBeTruthy();
    const edge = await admin.query(
      "select edge_type, origin, approval_status from public.lineage_edges where project_id = $1 and source_node_id = $2 and target_node_id = $3",
      [projectId, evalNode.id, conceptNode.id],
    );
    expect(edge.rows[0]).toMatchObject({ edge_type: "DERIVED_FROM", origin: "human", approval_status: "approved" });

    // Listing + filters.
    const list = await api<{ data: EvaluationBody[]; meta: { total: number } }>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/evaluations?conceptId=${conceptId}&dataClassification=user_provided`,
    );
    expect(list.status).toBe(200);
    expect(list.body.meta.total).toBe(1);
    expect(list.body.data[0]!.id).toBe(evaluation.id);

    // Reclassification to verified_fact requires verified evidence.
    const premature = await api(owner.jar, "PATCH", `/api/evaluations/${evaluation.id}`, {
      dataClassification: "verified_fact",
    });
    expect(premature.status).toBe(422);

    const evidence = await makeEvidence(owner, projectId, { evaluationId: evaluation.id, conceptId });
    expect(evidence.status).toBe(201);
    expect(evidence.body.data.verificationStatus).toBe("unverified");
    expect(evidence.body.data.collectedBy).toBe(owner.id);

    // Unverified evidence is still not enough.
    expect(
      (await api(owner.jar, "PATCH", `/api/evaluations/${evaluation.id}`, { dataClassification: "verified_fact" })).status,
    ).toBe(422);

    // Explicit human verification of the evidence, then reclassification works.
    const verify = await api<{ data: { evidence: EvidenceBody } }>(
      owner.jar,
      "POST",
      `/api/evidence/${evidence.body.data.id}/decision`,
      { decision: "verify", note: "Checked the lab log" },
    );
    expect(verify.status).toBe(200);
    expect(verify.body.data.evidence).toMatchObject({
      verificationStatus: "verified",
      verifiedBy: owner.id,
    });
    expect(verify.body.data.evidence.verifiedAt).toBeTruthy();

    const reclassified = await api<{ data: EvaluationBody }>(
      owner.jar,
      "PATCH",
      `/api/evaluations/${evaluation.id}`,
      { dataClassification: "verified_fact" },
    );
    expect(reclassified.status).toBe(200);
    expect(reclassified.body.data.dataClassification).toBe("verified_fact");

    // The lineage node metadata reflects the reclassification and origin stays human.
    const updatedNode = await admin.query(
      "select origin, approval_status, metadata from public.lineage_nodes where project_id = $1 and ref_table = 'evaluations' and ref_id = $2",
      [projectId, evaluation.id],
    );
    expect(updatedNode.rows[0]).toMatchObject({ origin: "human", approval_status: "approved" });
    expect(updatedNode.rows[0].metadata.data_classification).toBe("verified_fact");

    // The last verified evidence of a verified_fact evaluation cannot be
    // unverified or deleted.
    const unverify = await api(owner.jar, "POST", `/api/evidence/${evidence.body.data.id}/decision`, { decision: "reset" });
    expect(unverify.status).toBe(409);
    expect((await api(owner.jar, "DELETE", `/api/evidence/${evidence.body.data.id}`)).status).toBe(409);

    // The lineage EVIDENCE node and VALIDATED_BY edge exist (evaluation -> evidence).
    const evNodes = await admin.query(
      "select id, node_type, origin, approval_status from public.lineage_nodes where project_id = $1 and ref_table = 'evidence_records' and ref_id = $2",
      [projectId, evidence.body.data.id],
    );
    expect(evNodes.rows[0]).toMatchObject({ node_type: "EVIDENCE", origin: "human", approval_status: "approved" });
    const evalNodeRow = await admin.query(
      "select id from public.lineage_nodes where project_id = $1 and ref_table = 'evaluations' and ref_id = $2",
      [projectId, evaluation.id],
    );
    const validatedEdge = await admin.query(
      "select edge_type, origin from public.lineage_edges where project_id = $1 and source_node_id = $2 and target_node_id = $3",
      [projectId, evalNodeRow.rows[0].id, evNodes.rows[0].id],
    );
    expect(validatedEdge.rows[0]).toMatchObject({ edge_type: "VALIDATED_BY", origin: "human" });

    // Deleting the evaluation is allowed for an editor, and removes its node
    // while the concept node stays (the concept still exists).
    expect((await api(owner.jar, "DELETE", `/api/evaluations/${evaluation.id}`)).status).toBe(204);
    const afterDelete = await admin.query(
      "select node_type, ref_id from public.lineage_nodes where project_id = $1 and ref_table = 'evaluations'",
      [projectId],
    );
    expect(afterDelete.rows).toHaveLength(0);
  });

  it("supports contradictory evidence, evidence decisions and assumption validation", async () => {
    const owner = await registerUser("ev-as-owner");
    const viewer = await registerUser("ev-as-viewer");
    const outsider = await registerUser("ev-as-outsider");
    const projectId = await createProject(owner);
    await addMember(owner, projectId, viewer.id, "viewer");
    const ideaId = await createIdea(owner, projectId);

    // Contradictory evidence recorded with real provenance.
    const contradiction = await makeEvidence(owner, projectId, {
      title: "Field test contradicts",
      description: "Charging was slower than expected in overcast conditions",
      provenance: "User field test notes, 2026-01-15",
      evidenceType: "user_test",
      stance: "contradicts",
      ideaId,
    });
    expect(contradiction.status).toBe(201);
    expect(contradiction.body.data.stance).toBe("contradicts");
    expect(contradiction.body.data.verificationStatus).toBe("unverified");

    // Missing provenance is rejected.
    expect((await makeEvidence(owner, projectId, { provenance: "  " })).status).toBe(422);
    // Client-supplied verification is rejected.
    expect((await makeEvidence(owner, projectId, { verificationStatus: "verified", verifiedBy: owner.id })).status).toBe(422);

    // Viewer cannot record or decide; outsider sees 404.
    expect((await makeEvidence(viewer, projectId)).status).toBe(403);
    expect((await api(viewer.jar, "POST", `/api/evidence/${contradiction.body.data.id}/decision`, { decision: "verify" })).status).toBe(403);
    expect((await api(outsider.jar, "POST", `/api/evidence/${contradiction.body.data.id}/decision`, { decision: "verify" })).status).toBe(404);
    expect((await api(outsider.jar, "GET", `/api/projects/${projectId}/evidence`)).status).toBe(404);
    expect((await api(null, "GET", `/api/projects/${projectId}/evidence`)).status).toBe(401);

    // Dispute decision does not record a verifier.
    const dispute = await api<{ data: { evidence: EvidenceBody } }>(
      owner.jar,
      "POST",
      `/api/evidence/${contradiction.body.data.id}/decision`,
      { decision: "dispute" },
    );
    expect(dispute.status).toBe(200);
    expect(dispute.body.data.evidence).toMatchObject({
      verificationStatus: "disputed",
      verifiedBy: null,
      verifiedAt: null,
    });

    // List evidence filters by stance / verification status.
    const filtered = await api<{ data: EvidenceBody[]; meta: { total: number } }>(
      viewer.jar,
      "GET",
      `/api/projects/${projectId}/evidence?stance=contradicts&verificationStatus=disputed`,
    );
    expect(filtered.status).toBe(200);
    expect(filtered.body.meta.total).toBe(1);

    // Evidence can be edited (stance/description) but never to verified directly.
    expect((await api(owner.jar, "PATCH", `/api/evidence/${contradiction.body.data.id}`, { title: "Updated title" })).status).toBe(200);
    expect((await api(owner.jar, "PATCH", `/api/evidence/${contradiction.body.data.id}`, { verificationStatus: "verified" })).status).toBe(422);
    expect((await api(owner.jar, "PATCH", `/api/evidence/${contradiction.body.data.id}`, { collectedBy: "someone" })).status).toBe(422);

    // Assumptions start unverified and always record the human validator.
    const created = await api<{ data: AssumptionBody }>(
      owner.jar,
      "POST",
      `/api/projects/${projectId}/assumptions`,
      { statement: "Hikers carry devices that need charging", ideaId },
    );
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      projectId,
      ideaId,
      status: "unverified",
      validatedBy: null,
      validatedAt: null,
      createdBy: owner.id,
      origin: "human",
    });
    const assumptionId = created.body.data.id;

    // Non-unverified validation requires a rationale.
    expect(
      (await api(owner.jar, "POST", `/api/assumptions/${assumptionId}/validation`, { status: "supported" })).status,
    ).toBe(422);
    // Viewer cannot validate; outsider 404.
    expect(
      (await api(viewer.jar, "POST", `/api/assumptions/${assumptionId}/validation`, { status: "supported", rationale: "x" })).status,
    ).toBe(403);
    expect(
      (await api(outsider.jar, "POST", `/api/assumptions/${assumptionId}/validation`, { status: "supported", rationale: "x" })).status,
    ).toBe(404);

    const validated = await api<{ data: AssumptionBody }>(
      owner.jar,
      "POST",
      `/api/assumptions/${assumptionId}/validation`,
      { status: "supported", rationale: "Confirmed by three field testers", evidenceId: contradiction.body.data.id },
    );
    expect(validated.status).toBe(200);
    expect(validated.body.data).toMatchObject({
      status: "supported",
      validationRationale: "Confirmed by three field testers",
      validatedBy: owner.id,
      evidenceId: contradiction.body.data.id,
    });
    expect(validated.body.data.validatedAt).toBeTruthy();

    // Validation cannot record another validator.
    expect(
      (await api(owner.jar, "POST", `/api/assumptions/${assumptionId}/validation`, {
        status: "supported",
        rationale: "x",
        validatedBy: "someone",
      })).status,
    ).toBe(422);

    // Listing + filtering by status.
    const list = await api<{ data: AssumptionBody[]; meta: { total: number } }>(
      viewer.jar,
      "GET",
      `/api/projects/${projectId}/assumptions?status=supported&ideaId=${ideaId}`,
    );
    expect(list.status).toBe(200);
    expect(list.body.meta.total).toBe(1);

    // Reset to unverified clears validation metadata.
    const reset = await api<{ data: AssumptionBody }>(
      owner.jar,
      "POST",
      `/api/assumptions/${assumptionId}/validation`,
      { status: "unverified" },
    );
    expect(reset.status).toBe(200);
    expect(reset.body.data).toMatchObject({
      status: "unverified",
      validationRationale: null,
      validatedBy: null,
      validatedAt: null,
      evidenceId: null,
    });

    // Recording an assumption against another project's idea is rejected.
    const otherProject = await createProject(owner, "Other Assumption Project");
    expect(
      (await api(owner.jar, "POST", `/api/projects/${otherProject}/assumptions`, { statement: "x", ideaId })).status,
    ).toBe(404);

    // Unknown assumption -> 404.
    expect(
      (await api(owner.jar, "POST", `/api/assumptions/${crypto.randomUUID()}/validation`, { status: "unverified" })).status,
    ).toBe(404);
  });

  it("compares stored evaluation results per data classification without inventing scores", async () => {
    const owner = await registerUser("ev-compare-owner");
    const outsider = await registerUser("ev-compare-outsider");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);
    const conceptA = await createConcept(owner, projectId, ideaId, "Concept A");
    const conceptB = await createConcept(owner, projectId, ideaId, "Concept B");

    const e1 = await makeEvaluation(owner, projectId, { conceptId: conceptA, score: 80 });
    const e2 = await makeEvaluation(owner, projectId, { conceptId: conceptA, score: 60 });
    const e3 = await makeEvaluation(owner, projectId, { conceptId: conceptB, score: null, dataClassification: "assumption" });
    expect([e1.status, e2.status, e3.status]).toEqual([201, 201, 201]);

    const evidence = await makeEvidence(owner, projectId, { conceptId: conceptA, stance: "supports" });
    expect(evidence.status).toBe(201);

    const compared = await api<{
      data: {
        projectId: string;
        concepts: Array<{
          conceptId: string;
          title: string;
          evaluationCount: number;
          scoreSummary: Array<{ dataClassification: string; count: number; scoredCount: number; averageScore: number | null }>;
          evaluations: unknown[];
          evidence: Array<{ stance: string; verificationStatus: string }>;
        }>;
      };
    }>(
      owner.jar,
      "GET",
      `/api/projects/${projectId}/evaluations/compare?conceptIds=${conceptA},${conceptB}`,
    );
    expect(compared.status).toBe(200);
    expect(compared.body.data.projectId).toBe(projectId);
    const [a, b] = compared.body.data.concepts;
    expect(a).toMatchObject({ conceptId: conceptA, title: "Concept A", evaluationCount: 2 });
    expect(a!.scoreSummary).toEqual([
      { dataClassification: "user_provided", count: 2, scoredCount: 2, averageScore: 70 },
    ]);
    expect(a!.evidence).toEqual([
      expect.objectContaining({
        stance: "supports",
        evidenceType: "measurement",
        verificationStatus: "unverified",
        title: "Lab measurement",
      }),
    ]);
    expect(b).toMatchObject({ conceptId: conceptB, title: "Concept B", evaluationCount: 1 });
    expect(b!.scoreSummary).toEqual([
      { dataClassification: "assumption", count: 1, scoredCount: 0, averageScore: null },
    ]);

    // Invalid queries.
    expect((await api(owner.jar, "GET", `/api/projects/${projectId}/evaluations/compare?conceptIds=${conceptA}`)).status).toBe(422);
    expect((await api(owner.jar, "GET", `/api/projects/${projectId}/evaluations/compare?conceptIds=${conceptA},${conceptA}`)).status).toBe(422);
    expect((await api(owner.jar, "GET", `/api/projects/${projectId}/evaluations/compare`)).status).toBe(422);
    expect((await api(owner.jar, "GET", `/api/projects/${projectId}/evaluations/compare?conceptIds=${conceptA},${crypto.randomUUID()}`)).status).toBe(404);
    // Another project's concept is not found.
    const otherProject = await createProject(outsider, "Other Compare Project");
    const otherIdea = await createIdea(outsider, otherProject);
    const otherConcept = await createConcept(outsider, otherProject, otherIdea, "Other concept");
    expect(
      (await api(owner.jar, "GET", `/api/projects/${projectId}/evaluations/compare?conceptIds=${conceptA},${otherConcept}`)).status,
    ).toBe(404);
    // Outsider cannot compare the project.
    expect(
      (await api(outsider.jar, "GET", `/api/projects/${projectId}/evaluations/compare?conceptIds=${conceptA},${conceptB}`)).status,
    ).toBe(404);
  });

  it("blocks deleting concepts/ideas with evaluation or evidence history (archive instead)", async () => {
    const owner = await registerUser("ev-del-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);
    const conceptId = await createConcept(owner, projectId, ideaId, "Concept with evaluation");
    const created = await makeEvaluation(owner, projectId, { conceptId });
    expect(created.status).toBe(201);

    expect((await api(owner.jar, "DELETE", `/api/concepts/${conceptId}`)).status).toBe(409);
    expect((await api(owner.jar, "DELETE", `/api/ideas/${ideaId}`)).status).toBe(409);

    // Deleting the evaluation and then the concept succeeds.
    expect((await api(owner.jar, "DELETE", `/api/evaluations/${created.body.data.id}`)).status).toBe(204);
    expect((await api(owner.jar, "DELETE", `/api/concepts/${conceptId}`)).status).toBe(204);

    // Get on a missing evaluation is 404.
    expect((await api(owner.jar, "GET", `/api/evaluations/${created.body.data.id}`)).status).toBe(404);
  });

  it("keeps the database provenance invariants: verified_fact requires verified evidence, verified evidence requires a verifier, assumptions require a validator", async () => {
    const owner = await registerUser("ev-db-owner");
    const projectId = await createProject(owner);
    const ideaId = await createIdea(owner, projectId);
    const conceptId = await createConcept(owner, projectId, ideaId, "Concept DB");
    const evaluation = await makeEvaluation(owner, projectId, { conceptId });
    expect(evaluation.status).toBe(201);
    const evaluationId = evaluation.body.data.id;

    // Direct DB attempt: AI evaluation is not allowed to be verified_fact.
    await expect(
      admin.query(
        "insert into public.evaluations (project_id, concept_id, evaluation_type, data_classification, title, content, source_model) values ($1, $2, 'feasibility', 'verified_fact', 'T', 'C', 'm')",
        [projectId, conceptId],
      ),
    ).rejects.toThrow(/evaluations_ai_not_verified/);

    // Direct DB attempt: verified_fact without verified evidence is refused.
    await expect(
      admin.query("update public.evaluations set data_classification = 'verified_fact' where id = $1", [evaluationId]),
    ).rejects.toThrow(/verified_fact requires at least one verified evidence record/);

    // Direct DB attempt: verified evidence without a verified_at timestamp.
    const ev = await makeEvidence(owner, projectId, { evaluationId });
    expect(ev.status).toBe(201);
    await expect(
      admin.query("update public.evidence_records set verification_status = 'verified' where id = $1", [ev.body.data.id]),
    ).rejects.toThrow(/verified evidence requires/);

    // Direct DB attempt: assumption validated without a validator.
    const asm = await api<{ data: AssumptionBody }>(
      owner.jar,
      "POST",
      `/api/projects/${projectId}/assumptions`,
      { statement: "Some assumption" },
    );
    expect(asm.status).toBe(201);
    await expect(
      admin.query(
        "update public.assumptions set status = 'supported', validation_rationale = 'r' where id = $1",
        [asm.body.data.id],
      ),
    ).rejects.toThrow(/assumption validation requires/);

    // Deleting the evaluator's account is safe: evaluations keep their row
    // with created_by null, evidence reverts to unverified if the verifier is
    // deleted, assumptions revert to unverified if the validator is deleted.
    const verified = await api(owner.jar, "POST", `/api/evidence/${ev.body.data.id}/decision`, { decision: "verify" });
    expect(verified.status).toBe(200);
    expect(
      (await api(owner.jar, "POST", `/api/assumptions/${asm.body.data.id}/validation`, { status: "supported", rationale: "ok" })).status,
    ).toBe(200);

    // Deleting the verifier's account (an editor, so the project survives)
    // reverts the record to unverified instead of failing the cascade.
    const verifier = await registerUser("ev-db-verifier");
    const project2 = await createProject(owner, "Verifier Project");
    await addMember(owner, project2, verifier.id, "editor");
    const ev2 = await makeEvidence(owner, project2);
    expect(ev2.status).toBe(201);
    expect((await api(verifier.jar, "POST", `/api/evidence/${ev2.body.data.id}/decision`, { decision: "verify" })).status).toBe(200);
    await cleanupUsers(admin, [verifier.email]);
    const afterUserDelete = await admin.query(
      "select verification_status, verified_by from public.evidence_records where id = $1",
      [ev2.body.data.id],
    );
    expect(afterUserDelete.rows[0]).toMatchObject({ verification_status: "unverified", verified_by: null });
  });
});
