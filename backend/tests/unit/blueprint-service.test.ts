import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { z } from "zod";
import { createHash } from "node:crypto";
import { resetServerEnvCache } from "@/lib/env/server";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { User } from "@supabase/supabase-js";
import {
  blueprintNarrativeOutputSchema,
  blueprintNarrativePrompt,
} from "@/prompts/blueprint/blueprint-generation.prompt";
import { generateBlueprintBodySchema } from "@/schemas/blueprint.schema";
import {
  buildBlueprintSnapshot,
  hashBlueprintSnapshot,
} from "@/services/blueprint.service";
import type { BlueprintSourceRows } from "@/repositories/blueprint.repository";

/**
 * Unit tests for Phase 7 blueprint snapshot assembly, schemas, prompt contract
 * and the narrative/idempotency flow (mocked AI + repositories).
 * Real DB/RLS/versioning/lineage behaviour is covered by
 * tests/integration/api-blueprints.test.ts.
 */

const requireProjectPermission = vi.fn();
const findIdeaById = vi.fn();
const findConceptById = vi.fn();
const findBlueprintById = vi.fn();
const insertBlueprint = vi.fn();
const listBlueprintsForProject = vi.fn();
const loadBlueprintSourceRows = vi.fn();
const generateStructured = vi.fn();
const beginIdempotentRequest = vi.fn();
const finishIdempotentRequest = vi.fn();

vi.mock("@/lib/auth/authorization", () => ({
  requireProjectPermission: (...args: unknown[]) => requireProjectPermission(...args),
}));
vi.mock("@/repositories/idea.repository", () => ({
  findIdeaById: (...args: unknown[]) => findIdeaById(...args),
}));
vi.mock("@/repositories/concept.repository", () => ({
  findConceptById: (...args: unknown[]) => findConceptById(...args),
}));
vi.mock("@/repositories/blueprint.repository", () => ({
  findBlueprintById: (...args: unknown[]) => findBlueprintById(...args),
  insertBlueprint: (...args: unknown[]) => insertBlueprint(...args),
  listBlueprintsForProject: (...args: unknown[]) => listBlueprintsForProject(...args),
  loadBlueprintSourceRows: (...args: unknown[]) => loadBlueprintSourceRows(...args),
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
const key = "blueprint-key-1234567890";

const emptyRows: BlueprintSourceRows = {
  project: { id: "project-1", name: "Solar Project", description: "Desc", status: "draft" },
  ideas: [],
  ideaVersions: [],
  analyses: [],
  references: [],
  extractedElements: [],
  concepts: [],
  selections: [],
  decisions: [],
  evaluations: [],
  evidence: [],
  assumptions: [],
  lineageNodes: [],
  lineageEdges: [],
};

const richRows: BlueprintSourceRows = {
  ...emptyRows,
  ideas: [
    {
      id: "idea-1",
      title: "Solar backpack",
      raw_idea: "A backpack with solar panels",
      problem_description: null,
      target_users: "Hikers",
      status: "active",
      current_version: 1,
      created_at: "t",
      updated_at: "t",
    },
  ],
  ideaVersions: [
    { id: "ver-1", idea_id: "idea-1", version_number: 1, title: "Solar backpack", change_summary: null, created_at: "t" },
  ],
  analyses: [
    {
      id: "an-p",
      idea_id: "idea-1",
      idea_version_id: "ver-1",
      analysis_type: "problem_identification",
      review_status: "accepted",
      prompt_id: "idea.problem_identification",
      prompt_version: "2.0.0",
      output: {
        coreProblem: "Devices run out of battery outdoors",
        problemStatement: "Hikers need charging outdoors",
        problemContext: "Outdoor trips",
        severity: { level: "medium" },
        confidence: { level: "medium" },
        validationQuestions: ["How often do devices run out?"],
      },
      created_at: "t",
    },
    {
      id: "an-d",
      idea_id: "idea-1",
      idea_version_id: "ver-1",
      analysis_type: "idea_dna",
      review_status: "unreviewed",
      prompt_id: "idea.dna",
      prompt_version: "2.0.0",
      output: {
        corePurpose: "Charge devices outdoors",
        fundamentalMechanism: "Solar panels on a backpack",
        differentiatingElements: ["Integrated panels"],
        transformationDirections: ["Add a battery bank"],
        provenance: { unknowns: ["Charging capacity"], needsValidation: [], providedByUser: [], aiInferences: [] },
      },
      created_at: "t",
    },
  ],
  references: [
    {
      id: "ref-1",
      title: "Solar study",
      source_type: "academic",
      source_url: "https://example.org/study",
      author: "Someone",
      publication: "Journal",
      status: "approved",
      origin: "human",
      idea_id: "idea-1",
    },
  ],
  extractedElements: [
    {
      id: "el-1",
      reference_id: "ref-1",
      label: "Flexible cell",
      element_type: "material",
      content: "Flexible thin-film cell",
      origin: "ai_suggestion",
      extraction_run_id: "ext-1",
    },
  ],
  concepts: [
    {
      id: "concept-1",
      idea_id: "idea-1",
      title: "Folding backpack",
      description: "Foldable panels",
      status: "active",
      origin: "ai_suggestion",
      generation_run_id: "run-1",
      created_at: "t",
      updated_at: "t",
    },
    {
      id: "concept-2",
      idea_id: "idea-1",
      title: "Solar pouch",
      description: "Detachable pouch",
      status: "draft",
      origin: "human",
      generation_run_id: null,
      created_at: "t",
      updated_at: "t",
    },
  ],
  selections: [
    { id: "sel-1", idea_id: "idea-1", concept_id: "concept-1", selected_by: "user-1", reason: "Best", created_at: "t" },
  ],
  decisions: [
    { id: "dec-1", concept_id: "concept-1", title: "Selected folding backpack", rationale: "Best fit", outcome: "selected", decided_by: "user-1", decided_at: "t" },
  ],
  evaluations: [
    {
      id: "eval-1",
      concept_id: "concept-1",
      idea_id: "idea-1",
      evaluation_type: "testing",
      data_classification: "user_provided",
      validation_outcome: "partially_validated",
      title: "Field test",
      score: 70,
      source_model: null,
      created_at: "t",
    },
  ],
  evidence: [
    {
      id: "ev-1",
      evaluation_id: "eval-1",
      concept_id: "concept-1",
      evidence_type: "measurement",
      stance: "supports",
      verification_status: "verified",
      title: "Measured output",
      provenance: "Lab log",
      collected_at: "t",
    },
  ],
  assumptions: [
    { id: "asm-1", statement: "Hikers carry devices", status: "supported", validation_rationale: "Interviews", origin: "human", idea_id: "idea-1", concept_id: null },
  ],
  lineageNodes: [
    { id: "n-1", node_type: "RAW_IDEA", label: "Idea version 1", origin: "human", approval_status: "approved", ref_table: "idea_versions", ref_id: "ver-1" },
    { id: "n-2", node_type: "CONCEPT", label: "AI concept: Folding backpack", origin: "ai_suggestion", approval_status: "pending", ref_table: "concepts", ref_id: "concept-1" },
  ],
  lineageEdges: [
    { id: "e-1", source_node_id: "n-2", target_node_id: "n-1", edge_type: "DERIVED_FROM", origin: "ai_suggestion", approval_status: "pending" },
  ],
};

const validNarrative = {
  executiveSummary: "Summary",
  valueProposition: "Value",
  functionalOverview: "Function",
  technicalConsiderations: "Technical",
  risksAndLimitations: ["Risk"],
  assumptions: ["Assumption"],
  unresolvedQuestions: ["Question"],
  recommendedNextSteps: ["Next step"],
  provenance: { providedByUser: [], aiInferences: [], unknowns: [], needsValidation: [] },
};

const storedBlueprint = {
  id: "bp-1",
  projectId: "project-1",
  ideaId: "idea-1",
  conceptId: "concept-1",
  sourceBlueprintId: null,
  title: "Innovation blueprint: Solar Project",
  version: 1,
  generationType: "manual",
  content: { snapshot: {}, narrative: null },
  generationModel: null,
  generationPromptVersion: null,
  requestGroupId: null,
  corrected: false,
  snapshotHash: "hash",
  sourceGeneratedAt: "t",
  createdBy: "user-1",
  createdAt: "t",
  updatedAt: "t",
};

describe("blueprint snapshot assembly (deterministic)", () => {
  it("marks every missing section instead of inventing data", () => {
    const snapshot = buildBlueprintSnapshot(emptyRows, {}, "2026-01-01T00:00:00.000Z");
    expect(snapshot.originalIdea).toBeNull();
    expect(snapshot.selectedConcept).toBeNull();
    expect(snapshot.missing).toEqual(
      expect.arrayContaining([
        "original_idea",
        "problem_definition",
        "idea_dna",
        "reference_sources",
        "selected_concept",
        "evaluation_results",
        "supporting_evidence",
        "creative_lineage",
      ]),
    );
    expect(snapshot.sourceRefs).toEqual([{ table: "projects", id: "project-1" }]);
    expect(snapshot.schemaVersion).toBe("1.0");
  });

  it("includes actual records with source ids and distinguishes AI suggestions from verified evidence", () => {
    const snapshot = buildBlueprintSnapshot(richRows, {}, "2026-01-01T00:00:00.000Z");
    expect(snapshot.originalIdea).toMatchObject({
      id: "idea-1",
      ideaVersionId: "ver-1",
      title: "Solar backpack",
    });
    expect(snapshot.problemDefinition).toMatchObject({
      analysisId: "an-p",
      reviewStatus: "accepted",
      coreProblem: "Devices run out of battery outdoors",
    });
    expect(snapshot.ideaDna).toMatchObject({ analysisId: "an-d", corePurpose: "Charge devices outdoors" });
    expect(snapshot.selectedConcept).toMatchObject({ id: "concept-1", selectionId: "sel-1" });
    expect(snapshot.alternativeConcepts.map((c) => c.id)).toEqual(["concept-2"]);
    expect(snapshot.evaluationResults).toHaveLength(1);
    expect(snapshot.evaluationResults[0]).toMatchObject({ dataClassification: "user_provided", score: 70 });
    expect(snapshot.supportingEvidence[0]).toMatchObject({ verificationStatus: "verified", stance: "supports" });
    expect(snapshot.unresolvedQuestions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ source: "problem_identification", question: "How often do devices run out?" }),
        expect.objectContaining({ source: "idea_dna", question: "Charging capacity" }),
      ]),
    );
    expect(snapshot.creativeLineageSummary).toMatchObject({ nodeCount: 2, edgeCount: 1 });
    expect(snapshot.creativeLineageSummary.nodeTypes).toEqual({ RAW_IDEA: 1, CONCEPT: 1 });
    // All section source ids are preserved.
    expect(snapshot.sourceRefs).toEqual(
      expect.arrayContaining([
        { table: "ideas", id: "idea-1" },
        { table: "idea_versions", id: "ver-1" },
        { table: "idea_analyses", id: "an-p" },
        { table: "references", id: "ref-1" },
        { table: "extracted_elements", id: "el-1" },
        { table: "concepts", id: "concept-1" },
        { table: "concept_selections", id: "sel-1" },
        { table: "decisions", id: "dec-1" },
        { table: "evaluations", id: "eval-1" },
        { table: "evidence_records", id: "ev-1" },
        { table: "assumptions", id: "asm-1" },
      ]),
    );
    expect(snapshot.missing).toEqual([]);
  });

  it("flags AI-only evaluations and unverified evidence explicitly", () => {
    const snapshot = buildBlueprintSnapshot(
      {
        ...emptyRows,
        evaluations: [
          {
            id: "eval-ai",
            concept_id: null,
            idea_id: null,
            evaluation_type: "feasibility",
            data_classification: "ai_prediction",
            validation_outcome: null,
            title: "AI guess",
            score: 80,
            source_model: "vendor/model",
            created_at: "t",
          },
        ],
        evidence: [
          {
            id: "ev-u",
            evaluation_id: null,
            concept_id: null,
            evidence_type: "observation",
            stance: "unclear",
            verification_status: "unverified",
            title: "Note",
            provenance: "Observed",
            collected_at: "t",
          },
        ],
      },
      {},
      "t",
    );
    expect(snapshot.missing).toEqual(expect.arrayContaining(["human_evaluation_results", "verified_evidence"]));
  });

  it("hash is deterministic and excludes generatedAt", () => {
    const a = buildBlueprintSnapshot(richRows, {}, "2026-01-01T00:00:00.000Z");
    const b = buildBlueprintSnapshot(richRows, {}, "2026-06-01T00:00:00.000Z");
    expect(hashBlueprintSnapshot(a)).toBe(hashBlueprintSnapshot(b));
    const c = buildBlueprintSnapshot(emptyRows, {}, "2026-01-01T00:00:00.000Z");
    expect(hashBlueprintSnapshot(a)).not.toBe(hashBlueprintSnapshot(c));
  });

  it("focuses on the requested idea and concept", () => {
    const snapshot = buildBlueprintSnapshot(richRows, { ideaId: "idea-1", conceptId: "concept-2" }, "t");
    // conceptId focus selects that concept as the selected concept when no selection matches it
    expect(snapshot.selectedConcept).toMatchObject({ id: "concept-2", selectionId: null });
  });
});

describe("blueprint schemas and prompt contract", () => {
  it("defaults includeNarrative to false and rejects unknown fields", () => {
    expect(generateBlueprintBodySchema.parse({})).toEqual({ includeNarrative: false });
    expect(generateBlueprintBodySchema.safeParse({ includeNarrative: "yes" }).success).toBe(false);
    expect(generateBlueprintBodySchema.safeParse({ extra: 1 }).success).toBe(false);
    expect(generateBlueprintBodySchema.safeParse({ title: "  " }).success).toBe(false);
  });

  it("prompt schema is strict-safe and the bounded output validates", () => {
    const json = JSON.stringify(z.toJSONSchema(blueprintNarrativePrompt.schema));
    expect(json).not.toContain("minLength");
    expect(json).not.toContain("maxLength");
    expect(json).not.toContain("maxItems");
    expect(blueprintNarrativeOutputSchema.safeParse(validNarrative).success).toBe(true);
    expect(blueprintNarrativeOutputSchema.safeParse({ executiveSummary: "x" }).success).toBe(false);
    expect(blueprintNarrativePrompt.system).toContain("missing");
  });
});

describe("blueprint service (mocked)", () => {
  const original = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    resetServerEnvCache();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_example";
    requireProjectPermission.mockResolvedValue({ projectId: "project-1", userId: "user-1", role: "editor" });
    findIdeaById.mockResolvedValue({ id: "idea-1", projectId: "project-1" });
    findConceptById.mockResolvedValue({ id: "concept-1", projectId: "project-1" });
    loadBlueprintSourceRows.mockResolvedValue(richRows);
    insertBlueprint.mockResolvedValue(storedBlueprint);
    generateStructured.mockResolvedValue({
      data: validNarrative,
      modelId: "vendor/model-a",
      usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
      corrected: false,
      requestGroupId: "group-1",
    });
    beginIdempotentRequest.mockResolvedValue({ state: "started", recordId: "idem-1", response: null });
    finishIdempotentRequest.mockResolvedValue(true);
  });

  afterEach(() => {
    process.env = { ...original };
    resetServerEnvCache();
  });

  it("builds a deterministic snapshot-only blueprint with no provider call and no idempotency key", async () => {
    const { generateBlueprint } = await import("@/services/blueprint.service");
    const result = await generateBlueprint(supabase, user, "project-1", {
      includeNarrative: false,
      ideaId: "idea-1",
      conceptId: "concept-1",
    });
    expect(result.replay).toBe(false);
    expect(generateStructured).not.toHaveBeenCalled();
    expect(beginIdempotentRequest).not.toHaveBeenCalled();
    expect(insertBlueprint).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({
        project_id: "project-1",
        idea_id: "idea-1",
        concept_id: "concept-1",
        generation_type: "manual",
        generation_model: null,
        request_group_id: null,
        created_by: "user-1",
      }),
    );
    const arg = insertBlueprint.mock.calls[0]![1] as { content: { snapshot: { originalIdea: { id: string } }; narrative: null }; snapshot_hash: string };
    expect(arg.content.snapshot.originalIdea.id).toBe("idea-1");
    expect(arg.content.narrative).toBeNull();
    expect(arg.snapshot_hash).toHaveLength(64);
  });

  it("requires an idempotency key for narrative generation, sends the snapshot as untrusted data and records the AI narrative", async () => {
    const { generateBlueprint } = await import("@/services/blueprint.service");
    await expect(
      generateBlueprint(supabase, user, "project-1", { includeNarrative: true }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(generateStructured).not.toHaveBeenCalled();

    const result = await generateBlueprint(supabase, user, "project-1", {
      includeNarrative: true,
      idempotencyKey: key,
    });
    expect(result.replay).toBe(false);
    expect(beginIdempotentRequest).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({ scope: "blueprint_generation", key }),
    );
    expect(generateStructured).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({
        task: "blueprint_generation",
        prompt: blueprintNarrativePrompt,
        allowCorrectionRetry: true,
      }),
    );
    const userContent = (generateStructured.mock.calls[0]![1] as { userContent: string }).userContent;
    expect(userContent).toMatch(/<untrusted_data_[0-9a-f]{16}>/);
    expect(userContent).toContain("Solar backpack");
    expect(userContent).toContain('"missing"');
    expect(insertBlueprint).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({
        generation_type: "ai",
        generation_model: "vendor/model-a",
        generation_prompt_version: "1.0.0",
        request_group_id: "group-1",
        corrected: false,
      }),
    );
    const arg = insertBlueprint.mock.calls[0]![1] as { content: { narrative: { output: { executiveSummary: string } } } };
    expect(arg.content.narrative.output.executiveSummary).toBe("Summary");
  });

  it("rejects invalid narrative output without persisting and marks idempotency failed", async () => {
    const { generateBlueprint } = await import("@/services/blueprint.service");
    generateStructured.mockResolvedValue({
      data: { executiveSummary: "only" },
      modelId: "vendor/model-a",
      usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
      corrected: false,
      requestGroupId: "group-1",
    });
    await expect(
      generateBlueprint(supabase, user, "project-1", { includeNarrative: true, idempotencyKey: key }),
    ).rejects.toMatchObject({ code: "AI_INVALID_OUTPUT" });
    expect(insertBlueprint).not.toHaveBeenCalled();
    expect(finishIdempotentRequest).toHaveBeenCalledWith(
      supabase,
      "idem-1",
      expect.objectContaining({ status: "failed", errorCode: "AI_INVALID_OUTPUT" }),
    );
  });

  it("replays a completed narrative request without calling the provider again", async () => {
    const { generateBlueprint } = await import("@/services/blueprint.service");
    beginIdempotentRequest.mockResolvedValue({
      state: "completed",
      recordId: "idem-1",
      response: { blueprint: storedBlueprint },
    });
    const result = await generateBlueprint(supabase, user, "project-1", {
      includeNarrative: true,
      idempotencyKey: key,
    });
    expect(result.replay).toBe(true);
    expect(result.blueprint.id).toBe("bp-1");
    expect(generateStructured).not.toHaveBeenCalled();
    expect(insertBlueprint).not.toHaveBeenCalled();
  });

  it("rejects cross-project idea/concept/source blueprint ids with NOT_FOUND", async () => {
    const { generateBlueprint } = await import("@/services/blueprint.service");
    findIdeaById.mockResolvedValueOnce({ id: "idea-x", projectId: "other-project" });
    await expect(
      generateBlueprint(supabase, user, "project-1", { includeNarrative: false, ideaId: "idea-x" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    findConceptById.mockResolvedValueOnce({ id: "concept-x", projectId: "other-project" });
    await expect(
      generateBlueprint(supabase, user, "project-1", { includeNarrative: false, conceptId: "concept-x" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    findBlueprintById.mockResolvedValueOnce({ ...storedBlueprint, projectId: "other-project" });
    await expect(
      generateBlueprint(supabase, user, "project-1", { includeNarrative: false, sourceBlueprintId: "bp-x" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(insertBlueprint).not.toHaveBeenCalled();
  });

  it("links a regeneration to its source blueprint version", async () => {
    const { generateBlueprint } = await import("@/services/blueprint.service");
    findBlueprintById.mockResolvedValue({ ...storedBlueprint, id: "bp-prev", version: 1 });
    await generateBlueprint(supabase, user, "project-1", {
      includeNarrative: false,
      sourceBlueprintId: "bp-prev",
    });
    expect(insertBlueprint).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({ source_blueprint_id: "bp-prev" }),
    );
  });
});
