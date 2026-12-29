import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { z } from "zod";
import { createHash } from "node:crypto";
import { resetServerEnvCache } from "@/lib/env/server";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { User } from "@supabase/supabase-js";
import {
  conceptGenerationOutputSchema,
  conceptGenerationPrompt,
} from "@/prompts/concepts/concept-generation.prompt";
import { generateConceptsBodySchema } from "@/schemas/concept-generation.schema";
import type { Idea, IdeaVersion } from "@/types/idea";

/**
 * Unit tests for the Phase 4D concept generation service and schemas with
 * mocked authorization, repositories and AI service. Real DB/RLS/lineage
 * behaviour is covered in tests/integration/api-concept-generation.test.ts.
 */

const requireProjectPermission = vi.fn();
const findIdeaById = vi.fn();
const findIdeaVersion = vi.fn();
const findIdeaVersionByNumber = vi.fn();
const findIdeaDnaById = vi.fn();
const findProblemIdentificationById = vi.fn();
const findExtractedElementById = vi.fn();
const persistConceptGeneration = vi.fn();
const generateStructured = vi.fn();
const beginIdempotentRequest = vi.fn();
const finishIdempotentRequest = vi.fn();

vi.mock("@/lib/auth/authorization", () => ({
  requireProjectPermission: (...args: unknown[]) => requireProjectPermission(...args),
}));
vi.mock("@/repositories/idea.repository", () => ({
  findIdeaById: (...args: unknown[]) => findIdeaById(...args),
}));
vi.mock("@/repositories/idea-version.repository", () => ({
  findIdeaVersion: (...args: unknown[]) => findIdeaVersion(...args),
  findIdeaVersionByNumber: (...args: unknown[]) => findIdeaVersionByNumber(...args),
}));
vi.mock("@/repositories/idea-analysis.repository", () => ({
  findIdeaDnaById: (...args: unknown[]) => findIdeaDnaById(...args),
  findProblemIdentificationById: (...args: unknown[]) => findProblemIdentificationById(...args),
}));
vi.mock("@/repositories/extracted-element.repository", () => ({
  findExtractedElementById: (...args: unknown[]) => findExtractedElementById(...args),
}));
vi.mock("@/repositories/concept-generation.repository", () => ({
  persistConceptGeneration: (...args: unknown[]) => persistConceptGeneration(...args),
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

const baseIdea: Idea = {
  id: "idea-1",
  projectId: "project-1",
  createdBy: "user-1",
  title: "Solar backpack",
  rawIdea: "A backpack with solar panels that charges devices outdoors",
  problemDescription: null,
  targetUsers: null,
  status: "draft",
  currentVersion: 1,
  analysis: null,
  analysisModel: null,
  analysisPromptVersion: null,
  analysisGeneratedAt: null,
  createdAt: "t",
  updatedAt: "t",
};

const baseVersion: IdeaVersion = {
  id: "version-1",
  ideaId: "idea-1",
  versionNumber: 1,
  title: "Solar backpack",
  rawIdea: "A backpack with solar panels that charges devices outdoors",
  problemDescription: null,
  targetUsers: null,
  changeSummary: null,
  createdBy: "user-1",
  createdAt: "t",
};

const validOutput = {
  concepts: [
    {
      title: "Foldable solar backpack",
      description: "Backpack with foldable solar panels.",
      differences: "Panels fold instead of fixed.",
      benefits: "Packs smaller.",
      limitations: "More hinge points.",
      nextSteps: "Prototype folding hinge.",
      rationale: "Derived from the backpack-plus-solar-panels idea.",
      assumptions: ["Hikers will fold panels"],
      dependencies: ["Flexible solar cells"],
    },
    {
      title: "Solar charger pouch",
      description: "Detachable solar pouch clipped to a backpack.",
      differences: "Detachable module.",
      benefits: "Can be used separately.",
      limitations: "Needs a clip system.",
      nextSteps: "Specify the clip.",
      rationale: "Modular interpretation of the same elements.",
      assumptions: [],
      dependencies: [],
    },
  ],
  provenance: {
    providedByUser: ["Solar backpack"],
    aiInferences: ["Foldable panels"],
    unknowns: ["Efficiency"],
    needsValidation: ["Folding durability"],
  },
};

const persistedConcepts = validOutput.concepts.map((c, i) => ({
  id: `concept-${i + 1}`,
  projectId: "project-1",
  ideaId: "idea-1",
  parentConceptId: null,
  createdBy: "user-1",
  title: c.title,
  description: c.description,
  differences: c.differences,
  benefits: c.benefits,
  limitations: c.limitations,
  nextSteps: c.nextSteps,
  status: "draft",
  origin: "ai_suggestion",
  generationModel: "vendor/model-a",
  generationPromptVersion: "3.0.0",
  generationInstructions: null,
  generationRunId: "run-1",
  approvedBy: null,
  approvedAt: null,
  createdAt: "t",
  updatedAt: "t",
}));

const key = "key-1234567890";

function aiResult(overrides: Record<string, unknown> = {}) {
  return {
    data: validOutput,
    modelId: "vendor/model-a",
    usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
    corrected: false,
    requestGroupId: "group-1",
    ...overrides,
  };
}

describe("generateConceptsBodySchema", () => {
  it("defaults count to 3 and accepts optional inputs", () => {
    expect(generateConceptsBodySchema.parse({})).toEqual({ count: 3 });
    const parsed = generateConceptsBodySchema.parse({
      dnaAnalysisId: "00000000-0000-4000-8000-000000000001",
      elementIds: ["00000000-0000-4000-8000-000000000002"],
      instructions: "Focus on portability",
      count: 4,
    });
    expect(parsed.count).toBe(4);
  });

  it("rejects out-of-range counts, invalid UUIDs and unknown fields", () => {
    expect(generateConceptsBodySchema.safeParse({ count: 0 }).success).toBe(false);
    expect(generateConceptsBodySchema.safeParse({ count: 6 }).success).toBe(false);
    expect(generateConceptsBodySchema.safeParse({ dnaAnalysisId: "x" }).success).toBe(false);
    expect(generateConceptsBodySchema.safeParse({ elements: [] }).success).toBe(false);
  });
});

describe("conceptGenerationOutputSchema", () => {
  it("accepts a valid output and rejects empty core fields or zero concepts", () => {
    expect(conceptGenerationOutputSchema.safeParse(validOutput).success).toBe(true);
    expect(
      conceptGenerationOutputSchema.safeParse({ ...validOutput, concepts: [] }).success,
    ).toBe(false);
    expect(
      conceptGenerationOutputSchema.safeParse({
        ...validOutput,
        concepts: [{ ...validOutput.concepts[0], title: "  " }],
      }).success,
    ).toBe(false);
  });

  it("the prompt JSON schema is strict-safe and carries the contract", () => {
    const json = JSON.stringify(z.toJSONSchema(conceptGenerationPrompt.schema));
    expect(json).not.toContain("minLength");
    expect(json).not.toContain("maxLength");
    expect(json).not.toContain("maxItems");
    expect(json).toContain("rationale");
    expect(json).toContain("assumptions");
    expect(json).toContain("provenance");
    expect(conceptGenerationPrompt.version).toBe("3.0.0");
  });
});

describe("concept generation service (mocked)", () => {
  const original = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    resetServerEnvCache();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_example";
    findIdeaById.mockResolvedValue(baseIdea);
    findIdeaVersion.mockResolvedValue(baseVersion);
    findIdeaVersionByNumber.mockResolvedValue(baseVersion);
    requireProjectPermission.mockResolvedValue({ projectId: "project-1", userId: "user-1", role: "editor" });
    beginIdempotentRequest.mockResolvedValue({ state: "started", recordId: "idem-1", response: null });
    finishIdempotentRequest.mockResolvedValue(true);
    generateStructured.mockResolvedValue(aiResult());
    persistConceptGeneration.mockResolvedValue({ runId: "run-1", concepts: persistedConcepts });
  });

  afterEach(() => {
    process.env = { ...original };
    resetServerEnvCache();
  });

  it("generates and persists concepts atomically under the concept_generation task/scope", async () => {
    const { generateConcepts } = await import("@/services/concept-generation.service");
    const result = await generateConcepts(supabase, user, "idea-1", {
      idempotencyKey: key,
      count: 2,
    });

    expect(result.replay).toBe(false);
    expect(result.runId).toBe("run-1");
    expect(result.concepts).toHaveLength(2);
    expect(result.corrected).toBe(false);
    expect(generateStructured).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({
        task: "concept_generation",
        prompt: conceptGenerationPrompt,
        actor: { userId: "user-1", projectId: "project-1" },
        allowCorrectionRetry: true,
      }),
    );
    expect(beginIdempotentRequest).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({ scope: "concept_generation", key }),
    );
    expect(persistConceptGeneration).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({
        projectId: "project-1",
        ideaId: "idea-1",
        ideaVersionId: "version-1",
        promptId: "concepts.generation",
        promptVersion: "3.0.0",
        modelId: "vendor/model-a",
        corrected: false,
      }),
    );
    // Only the table-backed fields are passed for persistence (never approved).
    const persistedArg = persistConceptGeneration.mock.calls[0]![1] as {
      concepts: Array<Record<string, unknown>>;
    };
    expect(persistedArg.concepts[0]).not.toHaveProperty("approved_by");
    expect(persistedArg.concepts[0]!.title).toBe("Foldable solar backpack");
  });

  it("includes an optional DNA analysis and validated elements of the same project as untrusted input", async () => {
    const { generateConcepts } = await import("@/services/concept-generation.service");
    findIdeaDnaById.mockResolvedValue({ id: "dna-1", output: { corePurpose: "charge outdoors" } });
    findExtractedElementById.mockResolvedValue({
      id: "el-1",
      projectId: "project-1",
      label: "Foldable panel",
      elementType: "material",
      content: "Foldable photovoltaic film",
      referenceId: "ref-1",
      rationale: "lighter",
      origin: "human",
      approvedBy: null,
    });
    await generateConcepts(supabase, user, "idea-1", {
      idempotencyKey: key,
      dnaAnalysisId: "dna-1",
      elementIds: ["el-1"],
      count: 2,
    });
    const userContent = (generateStructured.mock.calls[0]![1] as { userContent: string }).userContent;
    expect(userContent).toMatch(/<untrusted_data_[0-9a-f]{16}>/);
    expect(userContent).toContain("charge outdoors");
    expect(userContent).toContain("Foldable photovoltaic film");
  });

  it("accepts an AI-extracted element only after human approval, and always accepts human elements", async () => {
    const { generateConcepts } = await import("@/services/concept-generation.service");
    const unapproved = {
      id: "el-ai",
      projectId: "project-1",
      label: "AI element",
      elementType: "material",
      content: "AI-extracted content",
      referenceId: "ref-1",
      rationale: null,
      origin: "ai_suggestion",
      approvedBy: null,
    };
    findExtractedElementById.mockResolvedValueOnce(unapproved);
    await expect(
      generateConcepts(supabase, user, "idea-1", { idempotencyKey: key, elementIds: ["el-ai"], count: 3 }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(generateStructured).not.toHaveBeenCalled();

    // Once a human has approved it, the AI element is accepted as input.
    findExtractedElementById.mockResolvedValueOnce({ ...unapproved, approvedBy: "user-1", approvedAt: "t" });
    generateStructured.mockResolvedValue(aiResult());
    const approvedRun = await generateConcepts(supabase, user, "idea-1", {
      idempotencyKey: key,
      elementIds: ["el-ai"],
      count: 2,
    });
    expect(approvedRun.replay).toBe(false);
    expect(generateStructured).toHaveBeenCalledTimes(1);
  });

  it("includes an accepted problem-identification analysis, refuses rejected or revised analyses", async () => {
    const { generateConcepts } = await import("@/services/concept-generation.service");
    findProblemIdentificationById.mockResolvedValueOnce({
      id: "prob-1",
      ideaId: "idea-1",
      reviewStatus: "accepted",
      output: { coreProblem: "Devices run out of battery outdoors" },
    });
    generateStructured.mockResolvedValue(aiResult());
    const ok = await generateConcepts(supabase, user, "idea-1", {
      idempotencyKey: key,
      problemAnalysisId: "prob-1",
      count: 1,
    });
    expect(ok.replay).toBe(false);
    const userContent = (generateStructured.mock.calls[0]![1] as { userContent: string }).userContent;
    expect(userContent).toContain("problemIdentification");
    expect(userContent).toContain("Devices run out of battery outdoors");
    expect(persistConceptGeneration).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({
        inputSources: expect.objectContaining({ problemAnalysisId: "prob-1" }),
      }),
    );

    // Rejected or revision-requested analyses are not valid input.
    for (const status of ["rejected", "revised"]) {
      findProblemIdentificationById.mockResolvedValueOnce({
        id: "prob-x",
        ideaId: "idea-1",
        reviewStatus: status,
        output: { coreProblem: "x" },
      });
      await expect(
        generateConcepts(supabase, user, "idea-1", { idempotencyKey: key, problemAnalysisId: "prob-x", count: 1 }),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    }
    // Rejected DNA analysis is refused too.
    findIdeaDnaById.mockResolvedValueOnce({ id: "dna-x", reviewStatus: "rejected", output: {} });
    await expect(
      generateConcepts(supabase, user, "idea-1", { idempotencyKey: key, dnaAnalysisId: "dna-x", count: 1 }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });

    // Missing problem analysis -> NOT_FOUND.
    findProblemIdentificationById.mockResolvedValueOnce(null);
    await expect(
      generateConcepts(supabase, user, "idea-1", { idempotencyKey: key, problemAnalysisId: "missing", count: 1 }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("rejects an element or DNA analysis from another project/idea with NOT_FOUND", async () => {
    const { generateConcepts } = await import("@/services/concept-generation.service");
    findIdeaDnaById.mockResolvedValueOnce(null);
    await expect(
      generateConcepts(supabase, user, "idea-1", { idempotencyKey: key, dnaAnalysisId: "other", count: 3 }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    findExtractedElementById.mockResolvedValueOnce({
      id: "el-x",
      projectId: "other-project",
      label: "x",
      elementType: "other",
      content: "c",
      referenceId: "r",
      rationale: null,
      origin: "human",
      approvedBy: null,
    });
    await expect(
      generateConcepts(supabase, user, "idea-1", { idempotencyKey: key, elementIds: ["el-x"], count: 3 }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(generateStructured).not.toHaveBeenCalled();
  });

  it("rejects archived ideas and oversized input before any provider call", async () => {
    const { generateConcepts } = await import("@/services/concept-generation.service");
    findIdeaById.mockResolvedValueOnce({ ...baseIdea, status: "archived" });
    await expect(
      generateConcepts(supabase, user, "idea-1", { idempotencyKey: key, count: 3 }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(generateStructured).not.toHaveBeenCalled();

    process.env.AI_MAX_INPUT_CHARS = "100";
    resetServerEnvCache();
    await expect(
      generateConcepts(supabase, user, "idea-1", { idempotencyKey: key, count: 3 }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(generateStructured).not.toHaveBeenCalled();
  });

  it("replays a completed idempotency key without calling the AI or persisting again", async () => {
    const { generateConcepts } = await import("@/services/concept-generation.service");
    beginIdempotentRequest.mockResolvedValue({
      state: "completed",
      recordId: "idem-1",
      response: { runId: "run-1", concepts: persistedConcepts, corrected: false },
    });
    const result = await generateConcepts(supabase, user, "idea-1", { idempotencyKey: key, count: 2 });
    expect(result.replay).toBe(true);
    expect(result.runId).toBe("run-1");
    expect(generateStructured).not.toHaveBeenCalled();
    expect(persistConceptGeneration).not.toHaveBeenCalled();
  });

  it("rejects invalid AI output without persisting and marks idempotency failed", async () => {
    const { generateConcepts } = await import("@/services/concept-generation.service");
    generateStructured.mockResolvedValue(aiResult({ data: { concepts: [], provenance: validOutput.provenance } }));
    await expect(
      generateConcepts(supabase, user, "idea-1", { idempotencyKey: key, count: 3 }),
    ).rejects.toMatchObject({ code: "AI_INVALID_OUTPUT" });
    expect(persistConceptGeneration).not.toHaveBeenCalled();
    expect(finishIdempotentRequest).toHaveBeenCalledWith(
      supabase,
      "idem-1",
      expect.objectContaining({ status: "failed" }),
    );
  });

  it("surfaces persistence failure as an error without completing the idempotency record", async () => {
    const { generateConcepts } = await import("@/services/concept-generation.service");
    const { AppError } = await import("@/lib/errors/app-error");
    persistConceptGeneration.mockRejectedValue(new AppError("INTERNAL_ERROR", "A database error occurred"));
    await expect(
      generateConcepts(supabase, user, "idea-1", { idempotencyKey: key, count: 3 }),
    ).rejects.toMatchObject({ code: "INTERNAL_ERROR" });
    expect(
      finishIdempotentRequest.mock.calls.some(
        (call) => (call[2] as { status?: string }).status === "completed",
      ),
    ).toBe(false);
  });
});
