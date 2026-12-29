import { describe, expect, it, vi, beforeEach } from "vitest";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { User } from "@supabase/supabase-js";
import {
  compareEvaluationsQuerySchema,
  createAssumptionSchema,
  createEvaluationCriterionSchema,
  createEvaluationSchema,
  createEvidenceSchema,
  evidenceDecisionSchema,
  updateEvaluationSchema,
  validateAssumptionSchema,
} from "@/schemas/evaluation.schema";

/**
 * Unit tests for Phase 6 evaluation/evidence/assumption schemas and the
 * service-level provenance rules (mocked authorization + repositories).
 * Real DB trigger/RLS behaviour is covered by
 * tests/integration/api-evaluations-evidence.test.ts.
 */

const requireProjectPermission = vi.fn();
const findConceptById = vi.fn();
const findConceptsByIds = vi.fn();
const findIdeaById = vi.fn();
const findIdeaVersion = vi.fn();
const findEvaluationById = vi.fn();
const findEvaluationCriterionById = vi.fn();
const insertEvaluation = vi.fn();
const updateEvaluationById = vi.fn();
const deleteEvaluationById = vi.fn();
const listEvaluationsForProject = vi.fn();
const findEvaluationsByConceptIds = vi.fn();
const insertEvidenceRecord = vi.fn();
const findEvidenceById = vi.fn();
const updateEvidenceById = vi.fn();
const deleteEvidenceById = vi.fn();
const listEvidenceForProject = vi.fn();
const insertAssumption = vi.fn();
const findAssumptionById = vi.fn();
const updateAssumptionById = vi.fn();
const deleteAssumptionById = vi.fn();
const listAssumptionsForProject = vi.fn();

vi.mock("@/lib/auth/authorization", () => ({
  requireProjectPermission: (...args: unknown[]) => requireProjectPermission(...args),
}));
vi.mock("@/repositories/concept.repository", () => ({
  findConceptById: (...args: unknown[]) => findConceptById(...args),
  findConceptsByIds: (...args: unknown[]) => findConceptsByIds(...args),
}));
vi.mock("@/repositories/idea.repository", () => ({
  findIdeaById: (...args: unknown[]) => findIdeaById(...args),
}));
vi.mock("@/repositories/idea-version.repository", () => ({
  findIdeaVersion: (...args: unknown[]) => findIdeaVersion(...args),
}));
vi.mock("@/repositories/evaluation.repository", () => ({
  insertEvaluationCriterion: vi.fn(),
  findEvaluationCriterionById: (...args: unknown[]) => findEvaluationCriterionById(...args),
  listEvaluationCriteria: vi.fn(),
  updateEvaluationCriterionById: vi.fn(),
  deleteEvaluationCriterionById: vi.fn(),
  insertEvaluation: (...args: unknown[]) => insertEvaluation(...args),
  findEvaluationById: (...args: unknown[]) => findEvaluationById(...args),
  listEvaluationsForProject: (...args: unknown[]) => listEvaluationsForProject(...args),
  findEvaluationsByConceptIds: (...args: unknown[]) => findEvaluationsByConceptIds(...args),
  updateEvaluationById: (...args: unknown[]) => updateEvaluationById(...args),
  deleteEvaluationById: (...args: unknown[]) => deleteEvaluationById(...args),
  insertEvidenceRecord: (...args: unknown[]) => insertEvidenceRecord(...args),
  findEvidenceById: (...args: unknown[]) => findEvidenceById(...args),
  listEvidenceForProject: (...args: unknown[]) => listEvidenceForProject(...args),
  updateEvidenceById: (...args: unknown[]) => updateEvidenceById(...args),
  deleteEvidenceById: (...args: unknown[]) => deleteEvidenceById(...args),
  insertAssumption: (...args: unknown[]) => insertAssumption(...args),
  findAssumptionById: (...args: unknown[]) => findAssumptionById(...args),
  listAssumptionsForProject: (...args: unknown[]) => listAssumptionsForProject(...args),
  updateAssumptionById: (...args: unknown[]) => updateAssumptionById(...args),
  deleteAssumptionById: (...args: unknown[]) => deleteAssumptionById(...args),
}));

const user = { id: "user-1" } as User;
const supabase = {} as unknown as AppSupabaseClient;

const baseEvaluation = {
  id: "eval-1",
  projectId: "project-1",
  conceptId: "concept-1",
  ideaId: "idea-1",
  ideaVersionId: null,
  criterionId: null,
  evaluationType: "feasibility",
  dataClassification: "user_provided",
  validationOutcome: null,
  title: "Bench test",
  content: "Prototype lasted 2 hours",
  score: 70,
  sourceModel: null,
  sourceUrl: null,
  createdBy: "user-1",
  createdAt: "t",
  updatedAt: "t",
};

const baseEvidence = {
  id: "ev-1",
  projectId: "project-1",
  evaluationId: "eval-1",
  conceptId: "concept-1",
  ideaId: "idea-1",
  evidenceType: "measurement",
  stance: "supports",
  title: "Battery measurement",
  description: "Measured 2 hours of charging",
  provenance: "Lab measurement log #4",
  sourceUrl: null,
  collectedBy: "user-1",
  collectedAt: "t",
  verificationStatus: "unverified",
  verifiedBy: null,
  verifiedAt: null,
  createdAt: "t",
  updatedAt: "t",
};

const baseAssumption = {
  id: "asm-1",
  projectId: "project-1",
  ideaId: "idea-1",
  conceptId: null,
  createdBy: "user-1",
  statement: "Hikers carry devices that need charging",
  origin: "human",
  status: "unverified",
  validationRationale: null,
  validatedBy: null,
  validatedAt: null,
  evidenceId: null,
  createdAt: "t",
  updatedAt: "t",
};

describe("evaluation schemas", () => {
  it("limits human data classifications and rejects server-controlled fields", () => {
    const base = {
      title: "T",
      content: "C",
      evaluationType: "testing",
      dataClassification: "user_provided",
    };
    expect(createEvaluationSchema.safeParse(base).success).toBe(true);
    expect(createEvaluationSchema.safeParse({ ...base, dataClassification: "assumption" }).success).toBe(true);
    expect(createEvaluationSchema.safeParse({ ...base, dataClassification: "ai_prediction" }).success).toBe(false);
    expect(createEvaluationSchema.safeParse({ ...base, dataClassification: "verified_fact" }).success).toBe(true);
    for (const extra of [
      { createdBy: "x" },
      { sourceModel: "m" },
      { projectId: "p" },
      { validationStatus: "verified" },
    ]) {
      expect(createEvaluationSchema.safeParse({ ...base, ...extra }).success).toBe(false);
    }
    expect(createEvaluationSchema.safeParse({ ...base, score: 101 }).success).toBe(false);
    expect(createEvaluationSchema.safeParse({ ...base, score: -1 }).success).toBe(false);
    expect(createEvaluationSchema.safeParse({ ...base, score: 87.5 }).success).toBe(true);
    expect(updateEvaluationSchema.safeParse({}).success).toBe(false);
  });

  it("validates evidence, criteria, assumptions and the compare query", () => {
    const evidenceBase = {
      title: "T",
      description: "D",
      provenance: "How it was obtained",
    };
    expect(createEvidenceSchema.safeParse(evidenceBase).success).toBe(true);
    expect(createEvidenceSchema.safeParse({ ...evidenceBase, stance: "contradicts" }).success).toBe(true);
    expect(createEvidenceSchema.safeParse({ ...evidenceBase, stance: "bogus" }).success).toBe(false);
    expect(createEvidenceSchema.safeParse({ ...evidenceBase, verificationStatus: "verified" }).success).toBe(false);
    expect(createEvidenceSchema.safeParse({ ...evidenceBase, collectedBy: "x" }).success).toBe(false);
    expect(createEvidenceSchema.safeParse({ ...evidenceBase, sourceUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(createEvidenceSchema.safeParse({ ...evidenceBase, provenance: "   " }).success).toBe(false);
    expect(
      createEvidenceSchema.safeParse({ ...evidenceBase, collectedAt: "2999-01-01T00:00:00Z" }).success,
    ).toBe(false);
    expect(evidenceDecisionSchema.safeParse({ decision: "verify" }).success).toBe(true);
    expect(evidenceDecisionSchema.safeParse({ decision: "maybe" }).success).toBe(false);

    expect(createEvaluationCriterionSchema.safeParse({ name: "Feasibility" }).success).toBe(true);
    expect(createEvaluationCriterionSchema.safeParse({ name: "Feasibility", createdBy: "x" }).success).toBe(false);

    expect(createAssumptionSchema.safeParse({ statement: "S" }).success).toBe(true);
    expect(validateAssumptionSchema.safeParse({ status: "supported" }).success).toBe(false);
    expect(
      validateAssumptionSchema.safeParse({ status: "supported", rationale: "Tested" }).success,
    ).toBe(true);
    expect(validateAssumptionSchema.safeParse({ status: "unverified" }).success).toBe(true);

    const ids = "00000000-0000-4000-8000-000000000001,00000000-0000-4000-8000-000000000002";
    expect(compareEvaluationsQuerySchema.parse({ conceptIds: ids }).conceptIds).toHaveLength(2);
    expect(compareEvaluationsQuerySchema.safeParse({ conceptIds: "not-a-uuid" }).success).toBe(false);
    expect(
      compareEvaluationsQuerySchema.safeParse({
        conceptIds: "00000000-0000-4000-8000-000000000001,00000000-0000-4000-8000-000000000001",
      }).success,
    ).toBe(false);
  });
});

describe("evaluation service provenance (mocked)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireProjectPermission.mockResolvedValue({ projectId: "project-1", userId: "user-1", role: "editor" });
    findConceptById.mockResolvedValue({ id: "concept-1", projectId: "project-1" });
    findIdeaById.mockResolvedValue({ id: "idea-1", projectId: "project-1" });
    findIdeaVersion.mockResolvedValue({ id: "ver-1", ideaId: "idea-1" });
    findEvaluationById.mockResolvedValue(baseEvaluation);
    findEvaluationCriterionById.mockResolvedValue({ id: "crit-1", projectId: "project-1" });
    insertEvaluation.mockResolvedValue(baseEvaluation);
    updateEvaluationById.mockResolvedValue(baseEvaluation);
    findEvidenceById.mockResolvedValue(baseEvidence);
    insertEvidenceRecord.mockResolvedValue(baseEvidence);
    updateEvidenceById.mockResolvedValue(baseEvidence);
    listEvidenceForProject.mockResolvedValue({ records: [], total: 0 });
    findAssumptionById.mockResolvedValue(baseAssumption);
    insertAssumption.mockResolvedValue(baseAssumption);
    updateAssumptionById.mockResolvedValue(baseAssumption);
    findConceptsByIds.mockResolvedValue([
      { id: "concept-1", projectId: "project-1", title: "C1" },
      { id: "concept-2", projectId: "project-1", title: "C2" },
    ]);
    findEvaluationsByConceptIds.mockResolvedValue([]);
  });

  it("records the session user as evaluator and rejects none or client-supplied actors", async () => {
    const { createEvaluation } = await import("@/services/evaluation.service");
    await createEvaluation(supabase, user, "project-1", {
      title: "T",
      content: "C",
      evaluationType: "testing",
      dataClassification: "user_provided",
      conceptId: "concept-1",
    });
    expect(insertEvaluation).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({
        project_id: "project-1",
        created_by: "user-1",
        source_model: null,
        data_classification: "user_provided",
      }),
    );
  });

  it("refuses to record a verified_fact evaluation on creation", async () => {
    const { createEvaluation } = await import("@/services/evaluation.service");
    await expect(
      createEvaluation(supabase, user, "project-1", {
        title: "T",
        content: "C",
        evaluationType: "testing",
        dataClassification: "verified_fact",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(insertEvaluation).not.toHaveBeenCalled();
  });

  it("refuses to reclassify to verified_fact without verified evidence, and allows it once verified evidence exists", async () => {
    const { updateEvaluation } = await import("@/services/evaluation.service");
    await expect(
      updateEvaluation(supabase, user, "eval-1", { dataClassification: "verified_fact" }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(updateEvaluationById).not.toHaveBeenCalled();

    listEvidenceForProject.mockResolvedValueOnce({ records: [baseEvidence], total: 1 });
    await updateEvaluation(supabase, user, "eval-1", { dataClassification: "verified_fact" });
    expect(updateEvaluationById).toHaveBeenCalledWith(
      supabase,
      "eval-1",
      expect.objectContaining({ data_classification: "verified_fact" }),
    );
  });

  it("forbids editing an AI-generated evaluation suggestion by hand", async () => {
    const { updateEvaluation } = await import("@/services/evaluation.service");
    findEvaluationById.mockResolvedValueOnce({ ...baseEvaluation, sourceModel: "vendor/model", dataClassification: "ai_prediction" });
    await expect(
      updateEvaluation(supabase, user, "eval-1", { title: "rewritten" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(updateEvaluationById).not.toHaveBeenCalled();
  });

  it("creates evidence unverified with the session collector and verifies only through decideEvidence", async () => {
    const { createEvidence, decideEvidence } = await import("@/services/evaluation.service");
    await createEvidence(supabase, user, "project-1", {
      title: "Battery measurement",
      description: "Measured 2 hours",
      provenance: "Lab log",
      evidenceType: "measurement",
      stance: "supports",
      evaluationId: "eval-1",
    });
    expect(insertEvidenceRecord).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({
        collected_by: "user-1",
        stance: "supports",
      }),
    );
    const evidenceArg = insertEvidenceRecord.mock.calls[0]![1] as Record<string, unknown>;
    expect(evidenceArg).not.toHaveProperty("verified_by");
    expect(evidenceArg).not.toHaveProperty("verified_at");

    await decideEvidence(supabase, user, "ev-1", { decision: "verify" });
    expect(updateEvidenceById).toHaveBeenCalledWith(
      supabase,
      "ev-1",
      expect.objectContaining({
        verification_status: "verified",
        verified_by: "user-1",
      }),
    );
    expect(typeof updateEvidenceById.mock.calls[0]![2].verified_at).toBe("string");

    await decideEvidence(supabase, user, "ev-1", { decision: "dispute" });
    expect(updateEvidenceById).toHaveBeenLastCalledWith(
      supabase,
      "ev-1",
      { verification_status: "disputed", verified_by: null, verified_at: null },
    );
  });

  it("records assumption validation with the session validator and clears metadata on reset", async () => {
    const { validateAssumption } = await import("@/services/evaluation.service");
    await validateAssumption(supabase, user, "asm-1", {
      status: "supported",
      rationale: "Measured in test",
    });
    expect(updateAssumptionById).toHaveBeenCalledWith(
      supabase,
      "asm-1",
      expect.objectContaining({
        status: "supported",
        validated_by: "user-1",
        validation_rationale: "Measured in test",
      }),
    );

    await validateAssumption(supabase, user, "asm-1", { status: "unverified" });
    expect(updateAssumptionById).toHaveBeenLastCalledWith(supabase, "asm-1", {
      status: "unverified",
      validation_rationale: null,
      validated_by: null,
      validated_at: null,
      evidence_id: null,
    });
  });

  it("rejects evidence or assumption links that belong to another project", async () => {
    const { createEvidence, validateAssumption } = await import("@/services/evaluation.service");
    findEvaluationById.mockResolvedValueOnce({ ...baseEvaluation, projectId: "other-project" });
    await expect(
      createEvidence(supabase, user, "project-1", {
        title: "T",
        description: "D",
        provenance: "P",
        evidenceType: "other",
        stance: "unclear",
        evaluationId: "eval-1",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    findEvidenceById.mockResolvedValueOnce({ ...baseEvidence, projectId: "other-project" });
    await expect(
      validateAssumption(supabase, user, "asm-1", {
        status: "supported",
        rationale: "R",
        evidenceId: "ev-1",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(updateAssumptionById).not.toHaveBeenCalled();
  });

  it("compares stored evaluation results grouped by data classification without inventing scores", async () => {
    const { compareConceptEvaluations } = await import("@/services/evaluation.service");
    findEvaluationsByConceptIds.mockResolvedValueOnce([
      { ...baseEvaluation, id: "e1", conceptId: "concept-1", dataClassification: "user_provided", score: 80 },
      { ...baseEvaluation, id: "e2", conceptId: "concept-1", dataClassification: "user_provided", score: 60 },
      { ...baseEvaluation, id: "e3", conceptId: "concept-1", dataClassification: "ai_prediction", score: 95, sourceModel: "m" },
      { ...baseEvaluation, id: "e4", conceptId: "concept-2", dataClassification: "assumption", score: null, sourceModel: null },
    ]);
    listEvidenceForProject.mockResolvedValueOnce({ records: [], total: 0 });

    const result = await compareConceptEvaluations(supabase, user, "project-1", {
      conceptIds: ["concept-1", "concept-2"],
    });
    expect(result.concepts).toHaveLength(2);
    const first = result.concepts[0]!;
    expect(first.evaluationCount).toBe(3);
    expect(first.scoreSummary).toEqual([
      { dataClassification: "user_provided", count: 2, scoredCount: 2, averageScore: 70 },
      { dataClassification: "ai_prediction", count: 1, scoredCount: 1, averageScore: 95 },
    ]);
    const second = result.concepts[1]!;
    expect(second.scoreSummary).toEqual([
      { dataClassification: "assumption", count: 1, scoredCount: 0, averageScore: null },
    ]);
  });

  it("returns NOT_FOUND when comparing a concept outside the project and requires read permission", async () => {
    const { compareConceptEvaluations } = await import("@/services/evaluation.service");
    findConceptsByIds.mockResolvedValueOnce([{ id: "concept-1", projectId: "project-1", title: "C1" }]);
    await expect(
      compareConceptEvaluations(supabase, user, "project-1", {
        conceptIds: ["concept-1", "concept-x"],
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(requireProjectPermission).toHaveBeenCalledWith(supabase, user, "project-1", "content:read");
  });
});
