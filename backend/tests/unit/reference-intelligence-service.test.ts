import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { z } from "zod";
import { createHash } from "node:crypto";
import { resetServerEnvCache } from "@/lib/env/server";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { User } from "@supabase/supabase-js";
import {
  elementExtractionOutputSchema,
  elementExtractionPrompt,
} from "@/prompts/references/element-extraction.prompt";
import {
  normalizeReferenceDiscoverySourceType,
  referenceDiscoveryOutputSchema,
  referenceDiscoveryPrompt,
  REFERENCE_DISCOVERY_SOURCE_TYPE_MAX,
} from "@/prompts/references/reference-discovery.prompt";
import {
  transformationOpportunityOutputSchema,
  transformationOpportunityPrompt,
} from "@/prompts/references/transformation-opportunity.prompt";
import {
  discoverReferencesBodySchema,
  extractElementsBodySchema,
  proposeTransformationBodySchema,
} from "@/schemas/reference-intelligence.schema";

/**
 * Unit tests for the Phase 4C reference intelligence service, schemas and
 * prompt contracts, with mocked authorization, repositories and AI service.
 * Real DB/RLS/lineage behaviour is covered by
 * tests/integration/api-reference-intelligence.test.ts.
 */

const requireProjectPermission = vi.fn();
const findReferenceById = vi.fn();
const findExtractedElementById = vi.fn();
const findIdeaById = vi.fn();
const findIdeaVersionByNumber = vi.fn();
const persistReferenceExtraction = vi.fn();
const findReferenceExtractionById = vi.fn();
const listReferenceExtractions = vi.fn();
const persistReferenceSuggestions = vi.fn();
const findReferenceDiscoveryRunById = vi.fn();
const findReferenceSuggestionsByIds = vi.fn();
const listReferenceSuggestions = vi.fn();
const listReferenceDiscoveryRunSummaries = vi.fn();
const persistElementTransformationRun = vi.fn();
const findElementTransformationRunById = vi.fn();
const listElementTransformationRuns = vi.fn();
const generateStructured = vi.fn();
const beginIdempotentRequest = vi.fn();
const finishIdempotentRequest = vi.fn();

vi.mock("@/lib/auth/authorization", () => ({
  requireProjectPermission: (...args: unknown[]) => requireProjectPermission(...args),
}));
vi.mock("@/repositories/reference.repository", () => ({
  findReferenceById: (...args: unknown[]) => findReferenceById(...args),
}));
vi.mock("@/repositories/extracted-element.repository", () => ({
  findExtractedElementById: (...args: unknown[]) => findExtractedElementById(...args),
}));
vi.mock("@/repositories/idea.repository", () => ({
  findIdeaById: (...args: unknown[]) => findIdeaById(...args),
}));
vi.mock("@/repositories/idea-version.repository", () => ({
  findIdeaVersionByNumber: (...args: unknown[]) => findIdeaVersionByNumber(...args),
}));
vi.mock("@/repositories/reference-intelligence.repository", () => ({
  persistReferenceExtraction: (...args: unknown[]) => persistReferenceExtraction(...args),
  findReferenceExtractionById: (...args: unknown[]) => findReferenceExtractionById(...args),
  listReferenceExtractions: (...args: unknown[]) => listReferenceExtractions(...args),
  persistReferenceSuggestions: (...args: unknown[]) => persistReferenceSuggestions(...args),
  findReferenceDiscoveryRunById: (...args: unknown[]) => findReferenceDiscoveryRunById(...args),
  findReferenceSuggestionsByIds: (...args: unknown[]) => findReferenceSuggestionsByIds(...args),
  listReferenceSuggestions: (...args: unknown[]) => listReferenceSuggestions(...args),
  listReferenceDiscoveryRunSummaries: (...args: unknown[]) => listReferenceDiscoveryRunSummaries(...args),
  persistElementTransformationRun: (...args: unknown[]) => persistElementTransformationRun(...args),
  findElementTransformationRunById: (...args: unknown[]) => findElementTransformationRunById(...args),
  listElementTransformationRuns: (...args: unknown[]) => listElementTransformationRuns(...args),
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
const key = "refintel-key-1234567890";

const reference = {
  id: "ref-1",
  projectId: "project-1",
  ideaId: null,
  createdBy: "user-1",
  title: "Solar fabric study",
  sourceType: "academic",
  sourceUrl: "https://example.org/study",
  author: "Some Author",
  publication: "Journal",
  publishedAt: null,
  summary: "The study describes a flexible thin-film solar cell laminated directly onto fabric for outdoor use.",
  relevanceExplanation: null,
  status: "suggested",
  origin: "human",
  approvedBy: null,
  approvedAt: null,
  createdAt: "t",
  updatedAt: "t",
};

const element = {
  id: "el-1",
  referenceId: "ref-1",
  projectId: "project-1",
  label: "Flexible solar cell",
  elementType: "material",
  content: "Flexible thin-film solar cell laminated onto fabric.",
  rationale: "Could suit a backpack.",
  sourceExcerpt: "flexible thin-film solar cell laminated directly onto fabric",
  extractionRunId: "ext-1",
  origin: "ai_suggestion",
  approvedBy: null,
  approvedAt: null,
  createdBy: "user-1",
  createdAt: "t",
  updatedAt: "t",
};

const extraction = {
  id: "ext-1",
  projectId: "project-1",
  referenceId: "ref-1",
  createdBy: "user-1",
  promptId: "references.element_extraction",
  promptVersion: "2.0.0",
  modelId: "vendor/model-a",
  requestGroupId: "group-1",
  corrected: false,
  validationStatus: "schema_validated",
  inputSource: "reference_summary",
  inputSnapshot: {},
  extractedCount: 1,
  rejectedCount: 0,
  output: { elements: [] },
  createdAt: "t",
};

const validExtractionOutput = {
  elements: [
    {
      label: "Flexible solar cell",
      elementType: "material",
      content: "The source describes a flexible thin-film solar cell laminated onto fabric.",
      rationale: "Could be adapted to a backpack surface.",
      sourceExcerpt: "flexible thin-film solar cell laminated directly onto fabric",
    },
  ],
};

const validDiscoveryOutput = {
  searchKeywords: ["flexible photovoltaic fabric"],
  suggestions: [
    {
      title: "Peer-reviewed studies on flexible photovoltaics",
      sourceType: "academic",
      relevanceExplanation: "Could describe materials feasibility.",
      searchKeywords: ["flexible photovoltaic"],
      whatToLookFor: "Efficiency and durability figures.",
      verificationSteps: ["Confirm the journal exists in a library index"],
    },
  ],
};

const validTransformationOutput = {
  originalCharacteristic: "A flexible thin-film solar cell laminated onto fabric.",
  proposedTransformation: "Adapt the laminated-cell principle into a foldable backpack flap panel.",
  opportunities: [
    {
      title: "Foldable flap panel",
      description: "Panel folds with the backpack flap.",
      rationale: "Keeps the flexible lamination idea while addressing portability.",
      exampleApplication: "Daypack flap charging surface.",
      risks: ["Hinge wear"],
      constraints: "Needs durable encapsulant.",
    },
  ],
  risksAndLimitations: ["Charging depends on sunlight."],
  constraints: "Avoid reproducing patented patterns.",
  couldInspireConcept: "A foldable solar flap on a backpack.",
  provenance: {
    providedByUser: ["Flexible solar cell"],
    aiInferences: ["Foldable flap application"],
    unknowns: ["Real-world efficiency"],
    needsValidation: ["Prototype folding test"],
  },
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

describe("reference-intelligence request schemas", () => {
  it("validates extraction, discovery and transformation bodies strictly", () => {
    expect(extractElementsBodySchema.parse({})).toEqual({});
    expect(
      extractElementsBodySchema.safeParse({ referenceText: "too short" }).success,
    ).toBe(false);
    expect(
      extractElementsBodySchema.safeParse({ referenceText: "x".repeat(30001) }).success,
    ).toBe(false);
    expect(
      extractElementsBodySchema.safeParse({
        referenceText: "A long enough reference passage for extraction.",
        extra: 1,
      }).success,
    ).toBe(false);

    expect(discoverReferencesBodySchema.parse({})).toEqual({ count: 5 });
    expect(discoverReferencesBodySchema.safeParse({ count: 9 }).success).toBe(false);
    expect(discoverReferencesBodySchema.safeParse({ count: 0 }).success).toBe(false);
    expect(discoverReferencesBodySchema.safeParse({ sourceUrl: "https://example.org" }).success).toBe(false);

    expect(proposeTransformationBodySchema.parse({})).toEqual({});
    expect(proposeTransformationBodySchema.safeParse({ ideaId: "nope" }).success).toBe(false);
  });
});

describe("Phase 4C prompt contracts", () => {
  it("prompt JSON schemas are strict-safe and the bounded schemas validate representative outputs", () => {
    for (const prompt of [elementExtractionPrompt, referenceDiscoveryPrompt, transformationOpportunityPrompt]) {
      const json = JSON.stringify(z.toJSONSchema(prompt.schema));
      expect(json).not.toContain("minLength");
      expect(json).not.toContain("maxLength");
      expect(json).not.toContain("maxItems");
    }
    expect(elementExtractionPrompt.version).toBe("2.0.0");
    expect(elementExtractionOutputSchema.safeParse(validExtractionOutput).success).toBe(true);
    expect(elementExtractionOutputSchema.safeParse({ elements: [{ label: "x" }] }).success).toBe(false);
    expect(referenceDiscoveryOutputSchema.safeParse(validDiscoveryOutput).success).toBe(true);
    expect(
      referenceDiscoveryOutputSchema.safeParse({ searchKeywords: [], suggestions: [] }).success,
    ).toBe(true);
    expect(transformationOpportunityOutputSchema.safeParse(validTransformationOutput).success).toBe(true);
    expect(transformationOpportunityOutputSchema.safeParse({ originalCharacteristic: "x" }).success).toBe(false);
    // Discovery schema has no URL/author/publication fields at all.
    const discoveryJson = JSON.stringify(z.toJSONSchema(referenceDiscoveryPrompt.schema));
    expect(discoveryJson).not.toContain("sourceUrl");
    expect(discoveryJson).not.toContain("publication");
    expect(discoveryJson).not.toContain("author");
    // The provider JSON schema tells the model the 1-60 character limit via
    // the description (minLength/maxLength are forbidden in strict mode).
    const discoverySchema = z.toJSONSchema(referenceDiscoveryPrompt.schema) as unknown as {
      properties: { suggestions: { items: { properties: { sourceType: Record<string, unknown> } } } };
    };
    const sourceTypeSchema = discoverySchema.properties.suggestions.items.properties.sourceType;
    expect(sourceTypeSchema.type).toBe("string");
    expect(String(sourceTypeSchema.description)).toMatch(/60/);
    expect(sourceTypeSchema).not.toHaveProperty("minLength");
    expect(sourceTypeSchema).not.toHaveProperty("maxLength");
  });

  it("normalizeReferenceDiscoverySourceType handles boundaries, unicode and whitespace", () => {
    // Under the limit: collapses whitespace and trims only.
    expect(normalizeReferenceDiscoverySourceType("  academic   study  ")).toBe("academic study");
    // Exactly the limit (60 code points) is unchanged.
    const exact = "a".repeat(REFERENCE_DISCOVERY_SOURCE_TYPE_MAX);
    expect(normalizeReferenceDiscoverySourceType(exact)).toBe(exact);
    // One over the limit: hard cut at 60 code points (no space to cut on).
    const over = "b".repeat(REFERENCE_DISCOVERY_SOURCE_TYPE_MAX + 1);
    expect(normalizeReferenceDiscoverySourceType(over)).toBe("b".repeat(REFERENCE_DISCOVERY_SOURCE_TYPE_MAX));
    // Prefers a word-boundary cut and strips trailing punctuation / dangling "and".
    const sentence = "Peer-reviewed academic journal articles and systematic reviews on flexible photovoltaics";
    const normalized = normalizeReferenceDiscoverySourceType(sentence);
    expect(Array.from(normalized).length).toBeLessThanOrEqual(REFERENCE_DISCOVERY_SOURCE_TYPE_MAX);
    expect(normalized.endsWith("and")).toBe(false);
    expect(normalized.endsWith(" ")).toBe(false);
    expect(normalized).not.toMatch(/[,;:.\-/(]$/);
    // Unicode: limits by code points (like Postgres char_length), never splits a surrogate pair.
    const emoji = "📚".repeat(31); // 31 code points, 62 UTF-16 units
    expect(Array.from(normalizeReferenceDiscoverySourceType(emoji)).length).toBe(31);
    const mixed = "📚" + "x".repeat(70);
    const cut = normalizeReferenceDiscoverySourceType(mixed);
    expect(Array.from(cut).length).toBeLessThanOrEqual(REFERENCE_DISCOVERY_SOURCE_TYPE_MAX);
    expect(cut).not.toMatch(/\uD83D$/);
    // Blank stays blank so validation rejects it.
    expect(normalizeReferenceDiscoverySourceType("   \n\t ")).toBe("");
    // Idempotent.
    expect(normalizeReferenceDiscoverySourceType(normalized)).toBe(normalized);
  });

  it("normalizes an over-long sourceType during provider-schema parse instead of rejecting it", () => {
    const label = "Peer-reviewed academic journal articles and systematic literature reviews on flexible photovoltaics";
    expect(label.length).toBeGreaterThan(60);
    const parsed = referenceDiscoveryPrompt.schema.safeParse({
      searchKeywords: ["flexible solar"],
      suggestions: [
        {
          title: "Peer-reviewed studies",
          sourceType: label,
          relevanceExplanation: "Could describe materials.",
          searchKeywords: ["flexible photovoltaic"],
          whatToLookFor: "Efficiency and durability figures.",
          verificationSteps: ["Check the journal exists"],
        },
      ],
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    const sourceType = parsed.data.suggestions[0]!.sourceType;
    expect(sourceType.length).toBeGreaterThanOrEqual(1);
    expect(sourceType.length).toBeLessThanOrEqual(60);
    expect(sourceType).toContain("Peer-reviewed academic journal");
    // Blank labels are still rejected (the DB requires 1..60 chars).
    expect(
      referenceDiscoveryPrompt.schema.safeParse({
        searchKeywords: [],
        suggestions: [
          {
            title: "x",
            sourceType: "   ",
            relevanceExplanation: "r",
            searchKeywords: [],
            whatToLookFor: "w",
            verificationSteps: [],
          },
        ],
      }).success,
    ).toBe(false);
  });
});

describe("reference intelligence service (mocked)", () => {
  const original = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    resetServerEnvCache();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_example";
    requireProjectPermission.mockResolvedValue({ projectId: "project-1", userId: "user-1", role: "editor" });
    findReferenceById.mockResolvedValue(reference);
    findExtractedElementById.mockResolvedValue(element);
    findIdeaById.mockResolvedValue({ id: "idea-1", projectId: "project-1" });
    findIdeaVersionByNumber.mockResolvedValue(null);
    beginIdempotentRequest.mockResolvedValue({ state: "started", recordId: "idem-1", response: null });
    finishIdempotentRequest.mockResolvedValue(true);
    persistReferenceExtraction.mockResolvedValue({ runId: "ext-1", elementIds: ["el-1"] });
    findReferenceExtractionById.mockResolvedValue(extraction);
    persistReferenceSuggestions.mockResolvedValue({ runId: "disc-1", suggestionIds: ["sug-1"] });
    findReferenceDiscoveryRunById.mockResolvedValue({
      id: "disc-1",
      projectId: "project-1",
      ideaId: null,
      createdBy: "user-1",
      promptId: "references.discovery",
      promptVersion: "1.1.0",
      modelId: "vendor/model-a",
      requestGroupId: "group-1",
      corrected: false,
      validationStatus: "schema_validated",
      inputSnapshot: {},
      output: validDiscoveryOutput,
      createdAt: "t",
    });
    findReferenceSuggestionsByIds.mockResolvedValue([
      {
        id: "sug-1",
        projectId: "project-1",
        ideaId: null,
        createdBy: "user-1",
        discoveryRunId: "disc-1",
        title: validDiscoveryOutput.suggestions[0]!.title,
        sourceType: "academic",
        relevanceExplanation: validDiscoveryOutput.suggestions[0]!.relevanceExplanation,
        searchKeywords: ["flexible photovoltaic"],
        whatToLookFor: validDiscoveryOutput.suggestions[0]!.whatToLookFor,
        verificationSteps: validDiscoveryOutput.suggestions[0]!.verificationSteps,
        createdAt: "t",
      },
    ]);
    persistElementTransformationRun.mockResolvedValue({ runId: "tr-1" });
    findElementTransformationRunById.mockResolvedValue({
      id: "tr-1",
      projectId: "project-1",
      elementId: "el-1",
      createdBy: "user-1",
      promptId: "references.transformation_opportunity",
      promptVersion: "1.0.0",
      modelId: "vendor/model-a",
      requestGroupId: "group-1",
      corrected: false,
      validationStatus: "schema_validated",
      origin: "ai_suggestion",
      inputSnapshot: {},
      output: validTransformationOutput,
      createdAt: "t",
    });
  });

  afterEach(() => {
    process.env = { ...original };
    resetServerEnvCache();
  });

  it("extracts only grounded elements (verbatim sourceExcerpt), removing invented ones", async () => {
    const { extractReferenceElements } = await import("@/services/reference-intelligence.service");
    generateStructured.mockResolvedValue(
      aiResult({
        elements: [
          ...validExtractionOutput.elements,
          {
            label: "Invented stat",
            elementType: "other",
            content: "Claims 40% efficiency.",
            rationale: "Not in source.",
            sourceExcerpt: "efficiency reaches forty percent in lab tests",
          },
          {
            label: "Too short quote",
            elementType: "other",
            content: "c",
            rationale: "r",
            sourceExcerpt: "solar",
          },
        ],
      }),
    );

    const result = await extractReferenceElements(supabase, user, "ref-1", { idempotencyKey: key });
    expect(result.replay).toBe(false);
    expect(result.corrected).toBe(false);
    expect(persistReferenceExtraction).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({
        projectId: "project-1",
        referenceId: "ref-1",
        promptId: "references.element_extraction",
        promptVersion: "2.0.0",
        inputSource: "reference_summary",
        rejectedCount: 2,
      }),
    );
    const persistedArg = persistReferenceExtraction.mock.calls[0]![1] as {
      elements: Array<{ label: string }>;
      output: { elements: Array<{ label: string }> };
    };
    expect(persistedArg.elements).toHaveLength(1);
    expect(persistedArg.elements[0]!.label).toBe("Flexible solar cell");
    expect(persistedArg.output.elements).toHaveLength(1);
    expect(generateStructured).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({
        task: "reference_extraction",
        prompt: elementExtractionPrompt,
        allowCorrectionRetry: true,
      }),
    );
    expect(beginIdempotentRequest).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({ scope: "reference_extraction", key }),
    );
  });

  it("requires referenceText or a store summary of at least 20 chars, and rejects cross-project ideas", async () => {
    const { extractReferenceElements } = await import("@/services/reference-intelligence.service");
    findReferenceById.mockResolvedValueOnce({ ...reference, summary: "short" });
    await expect(
      extractReferenceElements(supabase, user, "ref-1", { idempotencyKey: key }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(generateStructured).not.toHaveBeenCalled();

    findIdeaById.mockResolvedValueOnce({ id: "idea-2", projectId: "other-project" });
    await expect(
      extractReferenceElements(supabase, user, "ref-1", {
        idempotencyKey: key,
        referenceText: "A long enough user supplied reference passage.",
        ideaId: "idea-2",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(generateStructured).not.toHaveBeenCalled();
  });

  it("uses user-supplied referenceText as the grounded source and builds untrusted input with nonce delimiters", async () => {
    const { extractReferenceElements } = await import("@/services/reference-intelligence.service");
    generateStructured.mockResolvedValue(aiResult(validExtractionOutput));
    await extractReferenceElements(supabase, user, "ref-1", {
      idempotencyKey: key,
      referenceText:
        "The paper reports a flexible thin-film solar cell laminated directly onto fabric for outdoor charging.",
    });
    const userContent = (generateStructured.mock.calls[0]![1] as { userContent: string }).userContent;
    expect(userContent).toMatch(/<untrusted_data_[0-9a-f]{16}>/);
    expect(userContent).toContain("laminated directly onto fabric");
    expect(persistReferenceExtraction).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({ inputSource: "user_text", rejectedCount: 0 }),
    );
  });

  it("rejects invalid extraction output without persisting and marks idempotency failed", async () => {
    const { extractReferenceElements } = await import("@/services/reference-intelligence.service");
    generateStructured.mockResolvedValue(aiResult({ elements: [{ label: "missing all" }] }));
    await expect(
      extractReferenceElements(supabase, user, "ref-1", { idempotencyKey: key }),
    ).rejects.toMatchObject({ code: "AI_INVALID_OUTPUT" });
    expect(persistReferenceExtraction).not.toHaveBeenCalled();
    expect(finishIdempotentRequest).toHaveBeenCalledWith(
      supabase,
      "idem-1",
      expect.objectContaining({ status: "failed", errorCode: "AI_INVALID_OUTPUT" }),
    );
  });

  it("replays a completed extraction idempotency key without a provider call", async () => {
    const { extractReferenceElements } = await import("@/services/reference-intelligence.service");
    beginIdempotentRequest.mockResolvedValue({
      state: "completed",
      recordId: "idem-1",
      response: { extraction, elements: [element], corrected: false },
    });
    const result = await extractReferenceElements(supabase, user, "ref-1", { idempotencyKey: key });
    expect(result.replay).toBe(true);
    expect(result.extraction.id).toBe("ext-1");
    expect(generateStructured).not.toHaveBeenCalled();
  });

  it("discovers reference leads without any URL and persists a run plus suggestions under its own scope", async () => {
    const { discoverReferences } = await import("@/services/reference-intelligence.service");
    generateStructured.mockResolvedValue(aiResult(validDiscoveryOutput));

    const result = await discoverReferences(supabase, user, "project-1", { idempotencyKey: key, count: 1 });
    expect(result.replay).toBe(false);
    expect(result.runId).toBe("disc-1");
    expect(result.suggestions).toHaveLength(1);
    expect(result.searchKeywords).toEqual(["flexible photovoltaic fabric"]);
    expect(generateStructured).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({ task: "reference_discovery", prompt: referenceDiscoveryPrompt }),
    );
    expect(beginIdempotentRequest).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({ scope: "reference_discovery", key }),
    );
    expect(persistReferenceSuggestions).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({
        projectId: "project-1",
        ideaId: null,
        promptId: "references.discovery",
        promptVersion: "1.1.0",
        corrected: false,
      }),
    );
    // No URL field is ever sent to persistence.
    const arg = persistReferenceSuggestions.mock.calls[0]![1] as { suggestions: Array<Record<string, unknown>> };
    expect(arg.suggestions[0]).not.toHaveProperty("sourceUrl");
  });

  it("caps persisted discovery leads at the requested count and records the search direction in the run snapshot", async () => {
    const { discoverReferences } = await import("@/services/reference-intelligence.service");
    // The model returns three leads; the caller asked for one.
    generateStructured.mockResolvedValue(
      aiResult({
        searchKeywords: ["flexible photovoltaic fabric"],
        suggestions: [
          ...validDiscoveryOutput.suggestions,
          {
            title: "Third lead that exceeds the requested count",
            sourceType: "industry report",
            relevanceExplanation: "Extra.",
            searchKeywords: ["extra"],
            whatToLookFor: "Extra.",
            verificationSteps: ["Verify it"],
          },
        ],
      }),
    );
    persistReferenceSuggestions.mockResolvedValue({ runId: "disc-1", suggestionIds: ["sug-1"] });

    const result = await discoverReferences(supabase, user, "project-1", {
      idempotencyKey: key,
      count: 1,
      instructions: "Search direction: keeping drinks cool without electricity",
    });

    expect(result.suggestions).toHaveLength(1);
    const persistedArg = persistReferenceSuggestions.mock.calls[0]![1] as {
      suggestions: unknown[];
      output: { suggestions: unknown[] };
      inputSnapshot: Record<string, unknown>;
    };
    // Only the requested number of leads is persisted, and the stored output mirrors it.
    expect(persistedArg.suggestions).toHaveLength(1);
    expect(persistedArg.output.suggestions).toHaveLength(1);
    // The search direction is recorded so the history can show what was asked.
    expect(persistedArg.inputSnapshot).toMatchObject({
      instructions: "Search direction: keeping drinks cool without electricity",
      count: 1,
    });
  });

  it("normalizes all five over-long sourceType labels (production 2027-01-02 regression) so every persisted value satisfies the DB 1-60 limit", async () => {
    const { discoverReferences } = await import("@/services/reference-intelligence.service");
    // Reproduces the production failure where DeepSeek returned five
    // sourceType labels exceeding 60 characters and bounded validation threw
    // AI_INVALID_OUTPUT. Each label is now deterministically shortened to a
    // meaningful label <= 60 chars before validation and persistence.
    const overLong = [
      "Peer-reviewed academic journal articles and systematic literature reviews on flexible photovoltaic materials",
      "Government and intergovernmental standards documents, technical regulations and certification frameworks",
      "Independent industry and market research reports covering wearable energy harvesting and portable power",
      "Institutional heritage inventories, museum collection catalogues and ethnographic documentation records",
      "Manufacturer product datasheets, safety certificates and publicly available technical specification sheets",
    ];
    for (const label of overLong) expect(label.length).toBeGreaterThan(60);
    generateStructured.mockResolvedValue(
      aiResult({
        searchKeywords: ["flexible photovoltaic"],
        suggestions: overLong.map((sourceType, index) => ({
          ...validDiscoveryOutput.suggestions[0],
          title: `Lead ${index + 1}`,
          sourceType,
        })),
      }),
    );
    persistReferenceSuggestions.mockResolvedValue({
      runId: "disc-1",
      suggestionIds: ["sug-1", "sug-2", "sug-3", "sug-4", "sug-5"],
    });

    const result = await discoverReferences(supabase, user, "project-1", {
      idempotencyKey: key,
      count: 5,
    });

    const persistedArg = persistReferenceSuggestions.mock.calls[0]![1] as {
      suggestions: Array<{ sourceType: string }>;
      output: { suggestions: Array<{ sourceType: string }> };
    };
    expect(persistedArg.suggestions).toHaveLength(5);
    for (const suggestion of persistedArg.suggestions) {
      expect(suggestion.sourceType.length).toBeGreaterThanOrEqual(1);
      expect(suggestion.sourceType.length).toBeLessThanOrEqual(60);
      expect(suggestion.sourceType).toBe(suggestion.sourceType.trim());
    }
    for (const suggestion of persistedArg.output.suggestions) {
      expect(suggestion.sourceType.length).toBeGreaterThanOrEqual(1);
      expect(suggestion.sourceType.length).toBeLessThanOrEqual(60);
    }
    // The leading meaning is preserved, not replaced by a generic label.
    expect(persistedArg.suggestions[0]!.sourceType).toContain("Peer-reviewed academic journal");
    expect(persistedArg.suggestions[1]!.sourceType).toContain("Government");
    expect(persistedArg.suggestions[4]!.sourceType).toContain("Manufacturer product datasheets");
    expect(result.runId).toBe("disc-1");
  });

  it("still rejects a blank sourceType after normalization", async () => {
    const { discoverReferences } = await import("@/services/reference-intelligence.service");
    generateStructured.mockResolvedValue(
      aiResult({
        searchKeywords: ["k"],
        suggestions: [{ ...validDiscoveryOutput.suggestions[0], sourceType: "   " }],
      }),
    );
    await expect(
      discoverReferences(supabase, user, "project-1", { idempotencyKey: key, count: 1 }),
    ).rejects.toMatchObject({ code: "AI_INVALID_OUTPUT" });
    expect(persistReferenceSuggestions).not.toHaveBeenCalled();
  });

  it("lists discovery run summaries scoped to the project with cursor pagination", async () => {
    const { listReferenceDiscoveryRunsForProject } = await import("@/services/reference-intelligence.service");
    listReferenceDiscoveryRunSummaries.mockResolvedValue({
      runs: [
        {
          id: "run-2",
          discoveryRunId: "run-2",
          ideaId: null,
          createdAt: "2027-01-01T12:00:00Z",
          searchKeywords: ["craft"],
          instructions: "Search direction: traditional craft",
          requestedCount: 5,
          suggestionCount: 5,
        },
      ],
      hasMore: false,
    });

    const result = await listReferenceDiscoveryRunsForProject(supabase, user, "project-1", {
      limit: 20,
      order: "desc",
      before: "2027-01-01T12:00:00Z",
      beforeId: "11111111-1111-4111-8111-111111111111",
    });

    expect(result.runs).toHaveLength(1);
    expect(requireProjectPermission).toHaveBeenCalledWith(supabase, user, "project-1", "content:read");
    expect(listReferenceDiscoveryRunSummaries).toHaveBeenCalledWith(supabase, "project-1", {
      limit: 20,
      order: "desc",
      cursor: { createdAt: "2027-01-01T12:00:00Z", id: "11111111-1111-4111-8111-111111111111" },
    });
  });

  it("scopes stored suggestion listing to one discovery run when requested", async () => {
    const { listReferenceSuggestionsForProject } = await import("@/services/reference-intelligence.service");
    listReferenceSuggestions.mockResolvedValue({ suggestions: [], total: 0 });
    await listReferenceSuggestionsForProject(supabase, user, "project-1", {
      page: 1,
      pageSize: 20,
      order: "desc",
      discoveryRunId: "22222222-2222-4222-8222-222222222222",
    });
    expect(listReferenceSuggestions).toHaveBeenCalledWith(supabase, "project-1", {
      page: 1,
      pageSize: 20,
      order: "desc",
      discoveryRunId: "22222222-2222-4222-8222-222222222222",
    });
  });

  it("rejects invalid discovery output without persisting", async () => {
    const { discoverReferences } = await import("@/services/reference-intelligence.service");
    generateStructured.mockResolvedValue(
      aiResult({ searchKeywords: [], suggestions: [{ title: "", sourceType: "", relevanceExplanation: "", searchKeywords: [], whatToLookFor: "", verificationSteps: [] }] }),
    );
    await expect(
      discoverReferences(supabase, user, "project-1", { idempotencyKey: key, count: 5 }),
    ).rejects.toMatchObject({ code: "AI_INVALID_OUTPUT" });
    expect(persistReferenceSuggestions).not.toHaveBeenCalled();
  });

  it("proposes an element transformation and persists an AI-suggestion run without creating concepts", async () => {
    const { proposeElementTransformation } = await import("@/services/reference-intelligence.service");
    generateStructured.mockResolvedValue(aiResult(validTransformationOutput));

    const result = await proposeElementTransformation(supabase, user, "el-1", { idempotencyKey: key });
    expect(result.replay).toBe(false);
    expect(result.transformation.id).toBe("tr-1");
    expect(generateStructured).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({
        task: "element_transformation",
        prompt: transformationOpportunityPrompt,
      }),
    );
    expect(beginIdempotentRequest).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({ scope: "element_transformation", key }),
    );
    expect(persistElementTransformationRun).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({
        projectId: "project-1",
        elementId: "el-1",
        promptId: "references.transformation_opportunity",
        promptVersion: "1.0.0",
      }),
    );
    // The element's source excerpt is included in the untrusted input.
    const userContent = (generateStructured.mock.calls[0]![1] as { userContent: string }).userContent;
    expect(userContent).toMatch(/<untrusted_data_[0-9a-f]{16}>/);
    expect(userContent).toContain("laminated directly onto fabric");
  });

  it("returns NOT_FOUND for a missing element/reference and denies viewer writes", async () => {
    const { proposeElementTransformation, extractReferenceElements } = await import(
      "@/services/reference-intelligence.service"
    );
    findExtractedElementById.mockResolvedValueOnce(null);
    await expect(
      proposeElementTransformation(supabase, user, "missing", { idempotencyKey: key }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    const { forbidden } = await import("@/lib/errors/app-error");
    requireProjectPermission.mockRejectedValueOnce(forbidden());
    await expect(
      extractReferenceElements(supabase, user, "ref-1", { idempotencyKey: key }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(generateStructured).not.toHaveBeenCalled();
  });
});

describe("isExcerptGrounded", () => {
  it("matches verbatim quotes after whitespace/case normalization and ignores surrounding quotes", async () => {
    const { isExcerptGrounded, normalizeForQuoteMatch } = await import(
      "@/services/reference-intelligence.service"
    );
    const source = "The study describes a flexible thin-film solar cell\nlaminated directly onto fabric.";
    expect(isExcerptGrounded("flexible thin-film solar cell laminated directly onto fabric", source)).toBe(true);
    expect(isExcerptGrounded("  “Flexible thin-film solar cell laminated directly onto fabric.”  ", source)).toBe(true);
    expect(isExcerptGrounded("aLaminated", source)).toBe(false);
    expect(isExcerptGrounded("short", source)).toBe(false);
    expect(isExcerptGrounded("", source)).toBe(false);
    expect(normalizeForQuoteMatch("  A   B\tC ")).toBe("a b c");
  });
});
