import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { z } from "zod";
import { createHash } from "node:crypto";
import { resetServerEnvCache } from "@/lib/env/server";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { User } from "@supabase/supabase-js";
import {
  evaluationSuggestionOutputSchema,
  evaluationSuggestionPrompt,
} from "@/prompts/evaluations/evaluation-suggestion.prompt";
import { suggestEvaluationsBodySchema } from "@/schemas/evaluation-suggestion.schema";

/**
 * Unit tests for the Phase R3 AI evaluation suggestion service, prompt
 * contract and request schema with mocked authorization, repositories and AI
 * service. Real DB/RLS/idempotency behaviour is covered by
 * tests/integration/api-evaluation-suggestions.test.ts.
 */

const requireProjectPermission = vi.fn();
const findConceptById = vi.fn();
const findIdeaById = vi.fn();
const listEvaluationCriteria = vi.fn();
const listEvaluationsForProject = vi.fn();
const listEvidenceForProject = vi.fn();
const persistEvaluationSuggestions = vi.fn();
const findEvaluationSuggestionRunById = vi.fn();
const findEvaluationById = vi.fn();
const listEvaluationSuggestionRuns = vi.fn();
const generateStructured = vi.fn();
const beginIdempotentRequest = vi.fn();
const finishIdempotentRequest = vi.fn();

vi.mock("@/lib/auth/authorization", () => ({
  requireProjectPermission: (...args: unknown[]) => requireProjectPermission(...args),
}));
vi.mock("@/repositories/concept.repository", () => ({
  findConceptById: (...args: unknown[]) => findConceptById(...args),
}));
vi.mock("@/repositories/idea.repository", () => ({
  findIdeaById: (...args: unknown[]) => findIdeaById(...args),
}));
vi.mock("@/repositories/evaluation.repository", () => ({
  listEvaluationCriteria: (...args: unknown[]) => listEvaluationCriteria(...args),
  listEvaluationsForProject: (...args: unknown[]) => listEvaluationsForProject(...args),
  listEvidenceForProject: (...args: unknown[]) => listEvidenceForProject(...args),
  findEvaluationById: (...args: unknown[]) => findEvaluationById(...args),
}));
vi.mock("@/repositories/evaluation-suggestion.repository", () => ({
  persistEvaluationSuggestions: (...args: unknown[]) => persistEvaluationSuggestions(...args),
  findEvaluationSuggestionRunById: (...args: unknown[]) => findEvaluationSuggestionRunById(...args),
  listEvaluationSuggestionRuns: (...args: unknown[]) => listEvaluationSuggestionRuns(...args),
}));
vi.mock("@/services/ai.service", () => ({
  generateStructured: (...args: unknown[]) => generateStructured(...args),
}));
vi.mock("@/services/ai-idempotency.service", () => ({
  hashRequestPayload: (payload: unknown) =>
    createHash("sha256").update(JSON.stringify(payload)).digest("hex"),
  beginIdempotentRequest: (...args: unknown[]) => beginIdempotentRequest(...args),
  finishIdempotentRequest: (...args: unknown[]) => finishIdempotentRequest(...args),
}));

const user = { id: "user-1" } as User;
const supabase = {} as unknown as AppSupabaseClient;
const key = "eval-suggest-key-1234567890";

const concept = {
  id: "concept-1",
  projectId: "project-1",
  ideaId: "idea-1",
  parentConceptId: null,
  createdBy: "user-1",
  title: "Foldable solar flap",
  description: "A backpack flap with a flexible solar cell.",
  differences: null,
  benefits: null,
  limitations: null,
  nextSteps: null,
  status: "draft",
  origin: "ai_suggestion",
  generationModel: "m",
  generationPromptVersion: "2.0.0",
  generationInstructions: null,
  generationRunId: "run-0",
  approvedBy: null,
  approvedAt: null,
  createdAt: "t",
  updatedAt: "t",
};

const validOutput = {
  suggestions: [
    {
      evaluationType: "feasibility",
      title: "Feasibility: charging output",
      content: "Run a controlled charging test under partial sunlight.",
      assumptions: ["The panel fits a flap"],
      limitations: ["No efficiency data recorded"],
      questionsToValidate: ["What output is needed?"],
      confidence: { level: "medium", rationale: "Mechanism described, no data." },
    },
  ],
  provenance: {
    providedByUser: ["Flexible solar cell"],
    aiInferences: ["Charging test is relevant"],
    unknowns: ["Efficiency"],
    needsValidation: ["Charging test"],
  },
};

const storedRun = {
  id: "esrun-1",
  projectId: "project-1",
  conceptId: "concept-1",
  ideaId: "idea-1",
  createdBy: "user-1",
  promptId: "evaluations.suggestion",
  promptVersion: "1.0.0",
  modelId: "vendor/model-a",
  requestGroupId: "group-1",
  corrected: false,
  validationStatus: "schema_validated",
  inputSnapshot: {},
  output: validOutput,
  createdAt: "t",
};

const storedEvaluation = {
  id: "eval-1",
  projectId: "project-1",
  conceptId: "concept-1",
  ideaId: "idea-1",
  ideaVersionId: null,
  criterionId: null,
  evaluationType: "feasibility",
  dataClassification: "ai_prediction",
  validationOutcome: null,
  title: "Feasibility: charging output",
  content: "Run a controlled charging test under partial sunlight.",
  score: null,
  sourceModel: "vendor/model-a",
  sourceUrl: null,
  suggestionRunId: "esrun-1",
  createdBy: "user-1",
  createdAt: "t",
  updatedAt: "t",
};

function aiResult(data: unknown, overrides: Record<string, unknown> = {}) {
  return {
    data,
    modelId: "vendor/model-a",
    usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
    corrected: false,
    requestGroupId: "group-1",
    ...overrides,
  };
}

describe("evaluation suggestion schema and prompt contract", () => {
  it("validates the request body strictly", () => {
    expect(suggestEvaluationsBodySchema.parse({})).toEqual({});
    expect(suggestEvaluationsBodySchema.parse({ instructions: "Focus on risk" }).instructions).toBe("Focus on risk");
    expect(suggestEvaluationsBodySchema.safeParse({ instructions: "x".repeat(2001) }).success).toBe(false);
    expect(suggestEvaluationsBodySchema.safeParse({ extra: 1 }).success).toBe(false);
  });

  it("prompt JSON schema is strict-safe and bounded output validates", () => {
    const json = JSON.stringify(z.toJSONSchema(evaluationSuggestionPrompt.schema));
    expect(json).not.toContain("minLength");
    expect(json).not.toContain("maxLength");
    expect(json).not.toContain("maxItems");
    expect(json).toContain("evaluationType");
    expect(json).toContain("questionsToValidate");
    expect(json).not.toContain("score");
    expect(evaluationSuggestionPrompt.version).toBe("1.0.0");
    expect(evaluationSuggestionOutputSchema.safeParse(validOutput).success).toBe(true);
    expect(evaluationSuggestionOutputSchema.safeParse({ suggestions: [] }).success).toBe(false);
    expect(
      evaluationSuggestionOutputSchema.safeParse({
        ...validOutput,
        suggestions: [{ ...validOutput.suggestions[0], evaluationType: "not_a_type" }],
      }).success,
    ).toBe(false);
    expect(evaluationSuggestionPrompt.system).toContain("NOT measurements");
  });
});

describe("evaluation suggestion service (mocked)", () => {
  const original = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    resetServerEnvCache();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_example";
    requireProjectPermission.mockResolvedValue({ projectId: "project-1", userId: "user-1", role: "editor" });
    findConceptById.mockResolvedValue(concept);
    findIdeaById.mockResolvedValue({
      id: "idea-1",
      projectId: "project-1",
      title: "Solar backpack",
      rawIdea: "A backpack with solar panels",
      problemDescription: null,
      targetUsers: null,
    });
    listEvaluationCriteria.mockResolvedValue({
      criteria: [{ id: "crit-1", name: "Feasibility", description: null, evaluationType: "feasibility" }],
      total: 1,
    });
    listEvaluationsForProject.mockResolvedValue({ evaluations: [], total: 0 });
    listEvidenceForProject.mockResolvedValue({ records: [], total: 0 });
    generateStructured.mockResolvedValue(aiResult(validOutput));
    beginIdempotentRequest.mockResolvedValue({ state: "started", recordId: "idem-1", response: null });
    finishIdempotentRequest.mockResolvedValue(true);
    persistEvaluationSuggestions.mockResolvedValue({ runId: "esrun-1", evaluationIds: ["eval-1"] });
    findEvaluationSuggestionRunById.mockResolvedValue(storedRun);
    findEvaluationById.mockResolvedValue(storedEvaluation);
  });

  afterEach(() => {
    process.env = { ...original };
    resetServerEnvCache();
  });

  it("suggests, persists AI predictions as such (no score), and returns the run", async () => {
    const { suggestConceptEvaluations } = await import("@/services/evaluation-suggestion.service");
    const result = await suggestConceptEvaluations(supabase, user, "concept-1", { idempotencyKey: key });

    expect(result.replay).toBe(false);
    expect(result.corrected).toBe(false);
    expect(result.run.id).toBe("esrun-1");
    expect(result.evaluations).toHaveLength(1);
    expect(result.evaluations[0]).toMatchObject({
      dataClassification: "ai_prediction",
      sourceModel: "vendor/model-a",
      suggestionRunId: "esrun-1",
      score: null,
    });
    expect(requireProjectPermission).toHaveBeenCalledWith(supabase, user, "project-1", "ai:invoke");
    expect(generateStructured).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({
        task: "evaluation_suggestion",
        prompt: evaluationSuggestionPrompt,
        allowCorrectionRetry: true,
      }),
    );
    expect(beginIdempotentRequest).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({ scope: "evaluation_suggestion", key }),
    );
    expect(persistEvaluationSuggestions).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({
        projectId: "project-1",
        conceptId: "concept-1",
        promptId: "evaluations.suggestion",
        promptVersion: "1.0.0",
        corrected: false,
      }),
    );
    const userContent = (generateStructured.mock.calls[0]![1] as { userContent: string }).userContent;
    expect(userContent).toMatch(/<untrusted_data_[0-9a-f]{16}>/);
    expect(userContent).toContain("Foldable solar flap");
    expect(userContent).toContain("Feasibility");
  });

  it("marks stored evaluation classifications explicitly in the prompt input", async () => {
    const { suggestConceptEvaluations } = await import("@/services/evaluation-suggestion.service");
    listEvaluationsForProject.mockResolvedValueOnce({
      evaluations: [{ ...storedEvaluation, score: null }],
      total: 1,
    });
    await suggestConceptEvaluations(supabase, user, "concept-1", { idempotencyKey: key });
    const userContent = (generateStructured.mock.calls[0]![1] as { userContent: string }).userContent;
    expect(userContent).toContain('"dataClassification":"ai_prediction"');
  });

  it("rejects invalid AI output without persisting and marks idempotency failed", async () => {
    const { suggestConceptEvaluations } = await import("@/services/evaluation-suggestion.service");
    generateStructured.mockResolvedValue(aiResult({ suggestions: [] }));
    await expect(
      suggestConceptEvaluations(supabase, user, "concept-1", { idempotencyKey: key }),
    ).rejects.toMatchObject({ code: "AI_INVALID_OUTPUT" });
    expect(persistEvaluationSuggestions).not.toHaveBeenCalled();
    expect(finishIdempotentRequest).toHaveBeenCalledWith(
      supabase,
      "idem-1",
      expect.objectContaining({ status: "failed", errorCode: "AI_INVALID_OUTPUT" }),
    );
  });

  it("replays a completed request without calling the provider again", async () => {
    const { suggestConceptEvaluations } = await import("@/services/evaluation-suggestion.service");
    beginIdempotentRequest.mockResolvedValue({
      state: "completed",
      recordId: "idem-1",
      response: { run: storedRun, evaluations: [storedEvaluation], corrected: false },
    });
    const result = await suggestConceptEvaluations(supabase, user, "concept-1", { idempotencyKey: key });
    expect(result.replay).toBe(true);
    expect(result.run.id).toBe("esrun-1");
    expect(generateStructured).not.toHaveBeenCalled();
    expect(persistEvaluationSuggestions).not.toHaveBeenCalled();
  });

  it("maps in-progress/conflict idempotency states to CONFLICT", async () => {
    const { suggestConceptEvaluations } = await import("@/services/evaluation-suggestion.service");
    beginIdempotentRequest.mockResolvedValueOnce({ state: "in_progress", recordId: "idem-1", response: null });
    await expect(
      suggestConceptEvaluations(supabase, user, "concept-1", { idempotencyKey: key }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    beginIdempotentRequest.mockResolvedValueOnce({ state: "conflict", recordId: "idem-1", response: null });
    await expect(
      suggestConceptEvaluations(supabase, user, "concept-1", { idempotencyKey: key }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(generateStructured).not.toHaveBeenCalled();
  });
});
