import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  apiAvailable,
  cleanupUsers,
  createAdminClient,
  localSupabaseEnv,
  registerTestUser,
  requireApiPrerequisites,
  startApiServer,
  type ApiClient,
  type TestUser,
} from "./api-harness";
import {
  startMockProvider,
  validBlueprintNarrativeJson,
  validConceptGenerationJson,
  validElementExtractionJson,
  validEvaluationSuggestionJson,
  validIdeaAnalysisJson,
  validIdeaDnaJson,
  validProblemIdentificationJson,
  validReferenceDiscoveryJson,
  validTransformationJson,
  type MockProvider,
} from "./mock-provider";

/**
 * Phase P — end-to-end product journey (HTTP + database, local mock provider).
 *
 * Walks the complete journey in order through the real route → service →
 * database stack:
 *  1 authentication, 2 project creation, 3 idea creation & versioning,
 *  4 reference management, 5 idea analysis, 6 problem identification,
 *  7 idea DNA, 8 reference extraction, 9 concept generation,
 * 10 human approval/rejection, 11 branching & selection, 12 lineage graph,
 * 13 evaluation & evidence, 14 innovation blueprint, 15 collaboration &
 * activity history. Every step also asserts the traceability invariants
 * (AI suggestions stay pending until human review; provenance is attributed).
 */

const REQUIRE_DB = process.env.KARSAVENA_REQUIRE_DB === "1";

await requireApiPrerequisites();
const available = await apiAvailable();
const describeApi = REQUIRE_DB ? describe : describe.skipIf(!available);

const PRICING = JSON.stringify({
  version: "test-v1",
  effectiveDate: "2026-01-01",
  currency: "USD",
  models: { "mock/balanced": { inputPerMillion: 0.5, outputPerMillion: 1 } },
});

const REFERENCE_TEXT =
  "The study describes a flexible thin-film solar cell laminated directly onto fabric for outdoor charging.";

interface ListBody<T> {
  data: T[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

describeApi("Phase P — complete product journey", () => {
  let mock: MockProvider;
  let client: ApiClient;
  let admin: Awaited<ReturnType<typeof createAdminClient>>;
  const createdEmails: string[] = [];
  const supabaseEnv = localSupabaseEnv();
  const serviceRoleKey = supabaseEnv?.SERVICE_ROLE_KEY ?? "";

  function baseEnv(): Record<string, string> {
    return {
      NEXROUTER_API_KEY: "test-key-not-real",
      NEXROUTER_BASE_URL: mock.baseUrl,
      NEXROUTER_MODEL_BALANCED: "mock/balanced",
      NEXROUTER_MAX_RETRIES: "0",
      NEXROUTER_PRICING: PRICING,
      NEXROUTER_MODEL_CAPABILITIES: JSON.stringify({ "mock/balanced": { structuredOutputs: true } }),
      SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey,
    };
  }

  function api<T = unknown>(
    jar: TestUser["jar"] | null,
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) {
    return client.api<T>(jar, method, path, body, headers);
  }

  /** Route the mock provider's response by the request's structured-output schema name (derived from the prompt id). */
  function router(): void {
    mock.setHandler((request) => {
      const format = request.raw.response_format as
        | { type?: string; json_schema?: { name?: string } }
        | undefined;
      const name = format?.json_schema?.name ?? "";
      if (name === "idea_problem_identification") return { content: validProblemIdentificationJson() };
      if (name === "idea_dna") return { content: validIdeaDnaJson() };
      if (name === "references_element_extraction") return { content: validElementExtractionJson() };
      if (name === "references_discovery") return { content: validReferenceDiscoveryJson() };
      if (name === "references_transformation_opportunity") return { content: validTransformationJson() };
      if (name === "concepts_generation") return { content: validConceptGenerationJson() };
      if (name === "evaluations_suggestion") return { content: validEvaluationSuggestionJson() };
      if (name === "blueprints_generation") return { content: validBlueprintNarrativeJson() };
      if (name === "idea_analysis") return { content: validIdeaAnalysisJson() };
      if (name === "assistant_project") {
        return {
          content: JSON.stringify({
            answer: "Project summary.",
            citations: [],
            limitations: ["test"],
            confidence: { level: "low", rationale: "test" },
          }),
        };
      }
      return { content: validIdeaAnalysisJson() };
    });
  }

  beforeAll(async () => {
    mock = await startMockProvider(() => ({ content: validIdeaAnalysisJson() }));
    admin = await createAdminClient();
    client = await startApiServer(baseEnv());
    router();
  }, 60000);

  afterAll(async () => {
    await client?.stop();
    await mock?.close();
    if (admin) {
      await cleanupUsers(admin, createdEmails);
      await admin.end();
    }
  });

  it("walks the complete journey from authentication to collaboration with traceable lineage", async () => {
    // 1. Authentication — register an owner and a collaborator.
    const owner = await registerTestUser(client, "journey-owner", createdEmails);
    const editor = await registerTestUser(client, "journey-editor", createdEmails);
    const me = await api<{ data: { user: { id: string; email: string }; profile: unknown } }>(owner.jar, "GET", "/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.data.user.id).toBe(owner.id);
    expect((await api(null, "GET", "/api/auth/me")).status).toBe(401);

    // 2. Project creation + membership.
    const projectRes = await api<{ data: { id: string; role: string } }>(owner.jar, "POST", "/api/projects", {
      name: "Journey Project",
      description: "End-to-end product journey",
    });
    expect(projectRes.status).toBe(201);
    expect(projectRes.body.data.role).toBe("owner");
    const projectId = projectRes.body.data.id;
    expect((await api(owner.jar, "POST", `/api/projects/${projectId}/members`, { userId: editor.id, role: "editor" })).status).toBe(201);

    // 3. Idea creation and versioning (content edit creates a new immutable version).
    const ideaRes = await api<{ data: { id: string; currentVersion: number } }>(editor.jar, "POST", `/api/projects/${projectId}/ideas`, {
      title: "Solar backpack",
      rawIdea: "A backpack with solar panels for charging devices outdoors",
      targetUsers: "Hikers",
    });
    expect(ideaRes.status).toBe(201);
    const ideaId = ideaRes.body.data.id;
    expect(ideaRes.body.data.currentVersion).toBe(1);
    const updatedIdea = await api<{ data: { currentVersion: number; title: string } }>(editor.jar, "PATCH", `/api/ideas/${ideaId}`, {
      title: "Solar backpack v2",
      rawIdea: "A backpack with flexible solar panels for charging devices on multi-day hikes",
    });
    expect(updatedIdea.status).toBe(200);
    expect(updatedIdea.body.data.currentVersion).toBe(2);
    const versionList = await api<{ data: Array<{ id: string; versionNumber: number }> }>(editor.jar, "GET", `/api/ideas/${ideaId}/versions`);
    expect(versionList.status).toBe(200);
    expect(versionList.body.data.map((v) => v.versionNumber)).toEqual([2, 1]);

    // 4. Reference management: create, approve, extract AI elements, approve an element.
    const refRes = await api<{ data: { id: string; status: string } }>(editor.jar, "POST", `/api/projects/${projectId}/references`, {
      title: "Solar fabric study",
      sourceType: "academic",
      sourceUrl: "https://example.org/solar-fabric",
      summary: REFERENCE_TEXT,
      ideaId,
    });
    expect(refRes.status).toBe(201);
    expect(refRes.body.data.status).toBe("suggested");
    const referenceId = refRes.body.data.id;
    expect((await api(editor.jar, "POST", `/api/references/${referenceId}/decision`, { decision: "approve" })).status).toBe(200);

    // 5–7. Idea analysis, problem identification, Idea DNA (all immutable AI suggestions).
    for (const [path, type] of [
      [`/api/ideas/${ideaId}/analysis`, "idea_analysis"],
      [`/api/ideas/${ideaId}/problem-identification`, "problem_identification"],
      [`/api/ideas/${ideaId}/dna`, "idea_dna"],
    ] as const) {
      const run = await api<{ data: { analysis: { id: string; analysisType: string; origin: string; reviewStatus: string; ideaVersionNumber: number } } }>(
        editor.jar,
        "POST",
        path,
        {},
        { "Idempotency-Key": crypto.randomUUID() },
      );
      expect(run.status, `${path} ${JSON.stringify(run.body).slice(0, 300)}`).toBe(201);
      expect(run.body.data.analysis.analysisType).toBe(type);
      expect(run.body.data.analysis.origin).toBe("ai_suggestion");
      expect(run.body.data.analysis.reviewStatus).toBe("unreviewed");
      expect(run.body.data.analysis.ideaVersionNumber).toBe(2);
    }
    const analysisList = await api<ListBody<{ id: string; reviewStatus: string }>>(editor.jar, "GET", `/api/ideas/${ideaId}/analysis`);
    expect(analysisList.status).toBe(200);
    expect(analysisList.body.meta.total).toBe(1);
    const analysisId = analysisList.body.data[0]!.id;
    // Human review of the analysis (accept).
    const reviewRes = await api<{ data: { review: { decision: string; reviewerId: string } } }>(editor.jar, "POST", `/api/analyses/${analysisId}/reviews`, {
      decision: "accepted",
      rationale: "Useful structured breakdown.",
    });
    expect(reviewRes.status).toBe(201);

    // 8. Reference extraction: elements start as AI suggestions pending approval.
    const extraction = await api<{ data: { extraction: { id: string }; elements: Array<{ id: string; origin: string; approvedBy: string | null }> } }>(
      editor.jar,
      "POST",
      `/api/references/${referenceId}/extractions`,
      { referenceText: REFERENCE_TEXT, ideaId },
      { "Idempotency-Key": crypto.randomUUID() },
    );
    expect(extraction.status).toBe(201);
    expect(extraction.body.data.elements.length).toBeGreaterThan(0);
    const elementId = extraction.body.data.elements[0]!.id;
    expect(extraction.body.data.elements[0]!.origin).toBe("ai_suggestion");
    expect(extraction.body.data.elements[0]!.approvedBy).toBeNull();

    // Approval workflow: an unapproved AI element is NOT usable for concept generation.
    const blockedGen = await api<{ error: { code: string } }>(editor.jar, "POST", `/api/ideas/${ideaId}/concepts/generate`, { elementIds: [elementId], count: 1 }, { "Idempotency-Key": crypto.randomUUID() });
    expect(blockedGen.status).toBe(422);

    // Approve the AI element with a rationale (requires a human reviewer).
    const approveElement = await api<{ data: { approval: { decision: string; reviewerId: string }; approvedBy: string } }>(
      editor.jar,
      "POST",
      `/api/elements/${elementId}/reviews`,
      { decision: "approved", rationale: "Grounded and relevant." },
    );
    expect(approveElement.status).toBe(201);
    expect(approveElement.body.data.approvedBy).toBe(editor.id);

    // Transformation proposal (AI suggestion; creates no concept).
    const transformation = await api<{ data: { transformation: { id: string } } }>(
      editor.jar,
      "POST",
      `/api/elements/${elementId}/transformations`,
      { ideaId },
      { "Idempotency-Key": crypto.randomUUID() },
    );
    expect(transformation.status).toBe(201);

    // Reference discovery leads (not references).
    const discovery = await api<{ data: { suggestions: Array<{ id: string; title: string }> } }>(
      editor.jar,
      "POST",
      `/api/projects/${projectId}/references/discover`,
      { ideaId, count: 2 },
      { "Idempotency-Key": crypto.randomUUID() },
    );
    expect(discovery.status).toBe(201);
    expect(discovery.body.data.suggestions.length).toBeGreaterThan(0);

    // 9. Concept generation using the approved element + accepted problem analysis.
    const problemList = await api<ListBody<{ id: string; reviewStatus: string }>>(editor.jar, "GET", `/api/ideas/${ideaId}/problem-identification`);
    const problemId = problemList.body.data[0]!.id;
    const generated = await api<{ data: { concepts: Array<{ id: string; origin: string; approvedBy: string | null; approvedAt: string | null }> } }>(
      editor.jar,
      "POST",
      `/api/ideas/${ideaId}/concepts/generate`,
      { elementIds: [elementId], problemAnalysisId: problemId, count: 2 },
      { "Idempotency-Key": crypto.randomUUID() },
    );
    expect(generated.status).toBe(201);
    expect(generated.body.data.concepts).toHaveLength(2);
    for (const c of generated.body.data.concepts) {
      expect(c.origin).toBe("ai_suggestion");
      expect(c.approvedBy).toBeNull();
      expect(c.approvedAt).toBeNull();
    }
    const [conceptA, conceptB] = generated.body.data.concepts;

    // 10. Human approval and rejection of AI concepts.
    const approveConcept = await api<{ data: { approvedBy: string } }>(editor.jar, "POST", `/api/concepts/${conceptA!.id}/reviews`, {
      decision: "approved",
      rationale: "Clear direction worth prototyping.",
    });
    expect(approveConcept.status).toBe(201);
    expect(approveConcept.body.data.approvedBy).toBe(editor.id);
    const rejectConcept = await api<{ data: { approvedBy: string | null } }>(editor.jar, "POST", `/api/concepts/${conceptB!.id}/reviews`, {
      decision: "rejected",
      rationale: "Overlaps with an existing product.",
    });
    expect(rejectConcept.status).toBe(201);
    expect(rejectConcept.body.data.approvedBy).toBeNull();
    // History is append-only and shows both decisions.
    const history = await api<ListBody<{ decision: string }>>(editor.jar, "GET", `/api/concepts/${conceptA!.id}/reviews`);
    expect(history.body.data.map((h) => h.decision)).toEqual(["approved"]);

    // 11. Branching and selection.
    const branch = await api<{ data: { branch: { id: string }; targetConceptId: string; createdConcept: boolean } }>(
      editor.jar,
      "POST",
      `/api/concepts/${conceptA!.id}/branches`,
      { newConcept: { title: "Solar backpack with foldable flap", description: "A branch concept folding the panel into the flap." }, branchReason: "Explore foldable variant" },
    );
    expect(branch.status).toBe(201);
    expect(branch.body.data.createdConcept).toBe(true);
    const childConceptId = branch.body.data.targetConceptId;
    const selection = await api<{ data: { selection: { conceptId: string; selectedBy: string }; decision: { outcome: string } } }>(
      editor.jar,
      "POST",
      `/api/concepts/${childConceptId}/selection`,
      { reason: "Best balance of portability and charging surface." },
    );
    expect(selection.status).toBe(201);
    expect(selection.body.data.selection.selectedBy).toBe(editor.id);
    expect(selection.body.data.decision.outcome).toBe("selected");

    // 12. Creative lineage graph includes the recorded events and relationships.
    const lineage = await api<{ data: { nodes: Array<{ id: string; nodeType: string }>; edges: Array<{ edgeType: string }> } }>(
      editor.jar,
      "GET",
      `/api/projects/${projectId}/lineage`,
    );
    expect(lineage.status).toBe(200);
    const nodeTypes = new Set(lineage.body.data.nodes.map((n) => n.nodeType));
    for (const expected of ["RAW_IDEA", "REFERENCE", "EXTRACTED_ELEMENT", "TRANSFORMATION", "ANALYSIS", "CONCEPT", "DECISION"]) {
      expect(nodeTypes.has(expected), `lineage includes ${expected}`).toBe(true);
    }
    const edgeTypes = new Set(lineage.body.data.edges.map((e) => e.edgeType));
    for (const expected of ["DERIVED_FROM", "INSPIRED_BY", "SELECTED_AS", "EXTRACTED_FROM"]) {
      expect(edgeTypes.has(expected), `lineage includes edge ${expected}`).toBe(true);
    }

    // 13. Evaluation, evidence, assumption (human) + AI evaluation suggestion.
    const evalRes = await api<{ data: { id: string; dataClassification: string; createdBy: string } }>(editor.jar, "POST", `/api/projects/${projectId}/evaluations`, {
      title: "Charging feasibility",
      content: "A controlled test would show whether the foldable panel charges a phone.",
      evaluationType: "feasibility",
      dataClassification: "user_provided",
      conceptId: childConceptId,
    });
    expect(evalRes.status).toBe(201);
    expect(evalRes.body.data.createdBy).toBe(editor.id);
    const evaluationId = evalRes.body.data.id;
    const evidence = await api<{ data: { id: string; verificationStatus: string } }>(editor.jar, "POST", `/api/projects/${projectId}/evidence`, {
      title: "Bench measurement",
      description: "Measured 5W output under full sun.",
      provenance: "Lab notebook #4",
      evidenceType: "measurement",
      stance: "supports",
      evaluationId,
      conceptId: childConceptId,
    });
    expect(evidence.status).toBe(201);
    expect(evidence.body.data.verificationStatus).toBe("unverified");
    const verify = await api<{ data: { evidence: { verificationStatus: string; verifiedBy: string } } }>(editor.jar, "POST", `/api/evidence/${evidence.body.data.id}/decision`, { decision: "verify" });
    expect(verify.status).toBe(200);
    expect(verify.body.data.evidence).toMatchObject({ verificationStatus: "verified", verifiedBy: editor.id });
    // Reclassify the evaluation as verified_fact now that verified evidence exists.
    expect((await api(editor.jar, "PATCH", `/api/evaluations/${evaluationId}`, { dataClassification: "verified_fact" })).status).toBe(200);
    // Assumption + validation.
    const assumption = await api<{ data: { id: string; status: string } }>(editor.jar, "POST", `/api/projects/${projectId}/assumptions`, {
      statement: "Hikers will accept the extra weight of the panel.",
      conceptId: childConceptId,
    });
    expect(assumption.status).toBe(201);
    expect(assumption.body.data.status).toBe("unverified");
    const validated = await api<{ data: { status: string; validatedBy: string } }>(editor.jar, "POST", `/api/assumptions/${assumption.body.data.id}/validation`, {
      status: "supported",
      rationale: "Two hikers in the test group carried it without complaint.",
    });
    expect(validated.status).toBe(200);
    expect(validated.body.data).toMatchObject({ status: "supported", validatedBy: editor.id });
    // AI evaluation suggestion is stored as an immutable ai_prediction.
    const suggest = await api<{ data: { evaluations: Array<{ id: string; dataClassification: string; sourceModel: string; score: null }> } }>(
      editor.jar,
      "POST",
      `/api/concepts/${childConceptId}/evaluations/suggest`,
      {},
      { "Idempotency-Key": crypto.randomUUID() },
    );
    expect(suggest.status).toBe(201);
    for (const row of suggest.body.data.evaluations) {
      expect(row.dataClassification).toBe("ai_prediction");
      expect(row.sourceModel).toBe("mock/balanced");
      expect(row.score).toBeNull();
    }
    // Comparison endpoint summarizes stored evaluations by classification.
    const compare = await api<{ data: { concepts: Array<{ conceptId: string; evaluationCount: number; scoreSummary: Array<{ dataClassification: string }> }> } }>(
      editor.jar,
      "GET",
      `/api/projects/${projectId}/evaluations/compare?conceptIds=${conceptA!.id},${childConceptId}`,
    );
    expect(compare.status).toBe(200);
    expect(compare.body.data.concepts).toHaveLength(2);

    // 14. Innovation blueprint: deterministic snapshot + optional AI narrative version.
    const manualBlueprint = await api<{ data: { blueprint: { id: string; version: number; generationType: string } } }>(
      editor.jar,
      "POST",
      `/api/projects/${projectId}/blueprints`,
      { title: "Journey blueprint", ideaId, conceptId: childConceptId },
    );
    expect(manualBlueprint.status).toBe(201);
    expect(manualBlueprint.body.data.blueprint.version).toBe(1);
    expect(manualBlueprint.body.data.blueprint.generationType).toBe("manual");
    const aiBlueprint = await api<{ data: { blueprint: { id: string; version: number; generationType: string } } }>(
      editor.jar,
      "POST",
      `/api/projects/${projectId}/blueprints`,
      { ideaId, conceptId: childConceptId, includeNarrative: true },
      { "Idempotency-Key": crypto.randomUUID() },
    );
    expect(aiBlueprint.status).toBe(201);
    expect(aiBlueprint.body.data.blueprint.version).toBe(2);
    expect(aiBlueprint.body.data.blueprint.generationType).toBe("ai");

    // 15. Collaboration and activity history: comment, contributors, activity summary.
    const comment = await api<{ data: { id: string; authorId: string } }>(editor.jar, "POST", `/api/projects/${projectId}/comments`, {
      targetType: "concept",
      targetId: childConceptId,
      body: "Prototype the foldable flap next sprint.",
    });
    expect(comment.status).toBe(201);
    expect(comment.body.data.authorId).toBe(editor.id);
    const contributors = await api<{ data: Array<{ userId: string; activityCount: number }> }>(editor.jar, "GET", `/api/projects/${projectId}/contributors`);
    expect(contributors.status).toBe(200);
    expect(contributors.body.data.some((c) => c.userId === editor.id)).toBe(true);
    const activity = await api<ListBody<{ action: string; actorId: string | null }>>(editor.jar, "GET", `/api/projects/${projectId}/activity?pageSize=100`);
    expect(activity.status).toBe(200);
    const actions = new Set(activity.body.data.map((a) => a.action));
    for (const expected of [
      "project.created",
      "member.added",
      "idea.created",
      "reference.created",
      "reference.decision_changed",
      "analysis.created",
      "concept.created",
      "decision.created",
      "concept.selected",
      "comment.created",
      "blueprint.generated",
    ]) {
      expect(actions.has(expected), `activity includes ${expected}`).toBe(true);
    }
    // Every activity actor is a real recorded identity (never fabricated AI actors).
    expect(activity.body.data.every((a) => a.actorId === owner.id || a.actorId === editor.id)).toBe(true);
    const summary = await api<{ data: { total: number; latestActivityAt: string | null } }>(editor.jar, "GET", `/api/projects/${projectId}/activity/summary?days=7`);
    expect(summary.status).toBe(200);
    expect(summary.body.data.total).toBeGreaterThan(0);
    expect(summary.body.data.latestActivityAt).toBeTruthy();

    // Unauthorized users cannot access the project's resources.
    const outsider = await registerTestUser(client, "journey-outsider", createdEmails);
    for (const path of [
      `/api/projects/${projectId}`,
      `/api/ideas/${ideaId}`,
      `/api/references/${referenceId}`,
      `/api/concepts/${conceptA!.id}`,
      `/api/projects/${projectId}/lineage`,
      `/api/projects/${projectId}/activity`,
      `/api/projects/${projectId}/blueprints`,
    ]) {
      expect((await api(outsider.jar, "GET", path)).status, path).toBe(404);
    }
    expect((await api(null, "GET", `/api/projects/${projectId}`)).status).toBe(401);
  }, 120000);
});
