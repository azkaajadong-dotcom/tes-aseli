import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ideaAnalysisPrompt } from "@/prompts/idea/idea-analysis.prompt";
import { problemIdentificationPrompt } from "@/prompts/idea/problem-identification.prompt";
import { ideaDnaPrompt } from "@/prompts/idea/idea-dna.prompt";
import { elementExtractionPrompt } from "@/prompts/references/element-extraction.prompt";
import { referenceDiscoveryPrompt } from "@/prompts/references/reference-discovery.prompt";
import { transformationOpportunityPrompt } from "@/prompts/references/transformation-opportunity.prompt";
import { blueprintNarrativePrompt } from "@/prompts/blueprint/blueprint-generation.prompt";
import { evaluationSuggestionPrompt } from "@/prompts/evaluations/evaluation-suggestion.prompt";
import { conceptGenerationPrompt } from "@/prompts/concepts/concept-generation.prompt";
import { conceptComparisonPrompt } from "@/prompts/concepts/concept-comparison.prompt";
import { projectAssistantPrompt } from "@/prompts/assistant/project-assistant.prompt";
import type { PromptDefinition } from "@/prompts/types";

const ALL_PROMPTS: PromptDefinition<z.ZodType>[] = [
  ideaAnalysisPrompt,
  problemIdentificationPrompt,
  ideaDnaPrompt,
  elementExtractionPrompt,
  referenceDiscoveryPrompt,
  transformationOpportunityPrompt,
  blueprintNarrativePrompt,
  evaluationSuggestionPrompt,
  conceptGenerationPrompt,
  conceptComparisonPrompt,
  projectAssistantPrompt,
];

describe("prompt registry", () => {
  it("every prompt has a unique id and version plus the required metadata", () => {
    const ids = new Set<string>();
    for (const prompt of ALL_PROMPTS) {
      expect(prompt.id).toMatch(/^[a-z]+\.[a-z_]+$/);
      expect(prompt.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(ids.has(prompt.id)).toBe(false);
      ids.add(prompt.id);

      for (const field of ["purpose", "inputSpec", "outputSpec", "limitations", "system"] as const) {
        expect(prompt[field].trim().length).toBeGreaterThan(0);
      }
      expect(prompt.schema).toBeDefined();
      expect(prompt.temperature).toBeGreaterThanOrEqual(0);
      expect(prompt.temperature).toBeLessThanOrEqual(1);
    }
  });

  it("every prompt embeds the shared anti-fabrication and untrusted-data rules", () => {
    for (const prompt of ALL_PROMPTS) {
      expect(prompt.system).toContain("Never invent references");
      expect(prompt.system).toContain("<untrusted_data>");
      expect(prompt.system).toContain("human");
    }
  });

  it("every prompt's Zod schema converts to a JSON Schema object", () => {
    for (const prompt of ALL_PROMPTS) {
      const schema = z.toJSONSchema(prompt.schema) as Record<string, unknown>;
      expect(schema.type).toBe("object");
      expect(schema.properties).toBeDefined();
    }
  });

  it("validates representative structured outputs", () => {
    expect(
      ideaAnalysisPrompt.schema.safeParse({
        summary: "s",
        purpose: "p",
        problemSpace: "ps",
        targetAudience: ["a"],
        keyCharacteristics: ["k"],
        potentialStrengths: ["s"],
        assumptionsToValidate: ["a"],
        uncertainties: ["u"],
        explorationQuestions: ["q"],
        provenance: {
          providedByUser: ["p"],
          aiInferences: ["i"],
          unknowns: ["u"],
          needsValidation: ["n"],
        },
      }).success,
    ).toBe(true);
    expect(ideaAnalysisPrompt.schema.safeParse({ summary: "only" }).success).toBe(false);
    expect(
      problemIdentificationPrompt.schema.safeParse({
        coreProblem: "c",
        problemStatement: "s",
        problemContext: "ctx",
        affectedGroups: [{ group: "g", description: "d" }],
        painPoints: [{ painPoint: "p", affectedGroup: "g", description: "d" }],
        rootCauseHypotheses: [{ hypothesis: "h", rationale: "r", confidence: "medium" }],
        evidence: [{ claim: "c", source: null, supportStrength: "none", notes: "n" }],
        assumptions: [{ assumption: "a", rationale: "r" }],
        severity: { level: "unknown", rationale: "r" },
        problemGaps: [],
        validationQuestions: [],
        confidence: { level: "low", rationale: "r" },
        limitations: [],
        provenance: { providedByUser: [], aiInferences: [], unknowns: [], needsValidation: [] },
      }).success,
    ).toBe(true);
    expect(problemIdentificationPrompt.schema.safeParse({ coreProblem: "c" }).success).toBe(false);
    expect(
      ideaDnaPrompt.schema.safeParse({
        corePurpose: "p",
        fundamentalMechanism: "m",
        keyAttributes: [{ attribute: "a", description: "d", basis: "user_provided" }],
        functionalCharacteristics: [],
        experientialCharacteristics: [],
        underlyingPrinciples: [],
        differentiatingElements: [],
        constraints: [],
        dependencies: [],
        creativeOpportunities: [],
        transformationDirections: [],
        provenance: { providedByUser: [], aiInferences: [], unknowns: [], needsValidation: [] },
      }).success,
    ).toBe(true);
    expect(ideaDnaPrompt.schema.safeParse({ corePurpose: "p" }).success).toBe(false);
    expect(
      conceptGenerationPrompt.schema.safeParse({
        concepts: [
          {
            title: "t",
            description: "d",
            differences: "df",
            benefits: "b",
            limitations: "l",
            nextSteps: "n",
            rationale: "r",
            assumptions: ["a"],
            dependencies: ["x"],
          },
        ],
        provenance: { providedByUser: [], aiInferences: [], unknowns: [], needsValidation: [] },
      }).success,
    ).toBe(true);
    expect(conceptGenerationPrompt.schema.safeParse({ concepts: "nope" }).success).toBe(false);
    expect(conceptComparisonPrompt.schema.safeParse({ summary: "s", dimensions: [], tradeoffs: [], recommendationNote: "n" }).success).toBe(true);
    expect(projectAssistantPrompt.schema.safeParse({ answer: "a", citations: [], limitations: [] }).success).toBe(false);
    expect(
      projectAssistantPrompt.schema.safeParse({
        answer: "a",
        citations: [{ sourceType: "idea", sourceId: "idea-1", note: "n" }],
        limitations: [],
        confidence: { level: "high", rationale: "r" },
      }).success,
    ).toBe(true);
    expect(
      projectAssistantPrompt.schema.safeParse({
        answer: "a",
        citations: [{ sourceType: "made_up", sourceId: "x", note: "n" }],
        limitations: [],
        confidence: { level: "high", rationale: "r" },
      }).success,
    ).toBe(false);
    expect(projectAssistantPrompt.version).toBe("2.0.0");
    expect(
      elementExtractionPrompt.schema.safeParse({
        elements: [
          {
            label: "Flexible cell",
            elementType: "material",
            content: "Describes a flexible solar cell.",
            rationale: "Could suit a backpack.",
            sourceExcerpt: "flexible solar cell",
          },
        ],
      }).success,
    ).toBe(true);
    expect(
      elementExtractionPrompt.schema.safeParse({
        elements: [{ label: "X", elementType: "not_a_category", content: "c", rationale: "r", sourceExcerpt: "s" }],
      }).success,
    ).toBe(false);
    expect(
      referenceDiscoveryPrompt.schema.safeParse({
        searchKeywords: ["flexible solar"],
        suggestions: [
          {
            title: "Peer-reviewed studies on flexible photovoltaics",
            sourceType: "academic",
            relevanceExplanation: "Could describe materials.",
            searchKeywords: ["flexible photovoltaic"],
            whatToLookFor: "Efficiency and durability figures.",
            verificationSteps: ["Check the journal exists"],
          },
        ],
      }).success,
    ).toBe(true);
    expect(
      referenceDiscoveryPrompt.schema.safeParse({
        searchKeywords: [],
        suggestions: [{ title: "x", sourceType: "web", relevanceExplanation: "r", searchKeywords: [], whatToLookFor: "w", verificationSteps: [], sourceUrl: "https://example.org" }],
      }).success,
    ).toBe(false);
    expect(
      transformationOpportunityPrompt.schema.safeParse({
        originalCharacteristic: "Flexible solar cell",
        proposedTransformation: "Foldable panel on a backpack",
        opportunities: [
          { title: "Foldable", description: "d", rationale: "r", exampleApplication: "e", risks: [], constraints: "c" },
        ],
        risksAndLimitations: [],
        constraints: "c",
        couldInspireConcept: "Foldable backpack",
        provenance: { providedByUser: [], aiInferences: [], unknowns: [], needsValidation: [] },
      }).success,
    ).toBe(true);
    expect(
      transformationOpportunityPrompt.schema.safeParse({
        originalCharacteristic: "x",
      }).success,
    ).toBe(false);
    expect(
      blueprintNarrativePrompt.schema.safeParse({
        executiveSummary: "s",
        valueProposition: "v",
        functionalOverview: "f",
        technicalConsiderations: "t",
        risksAndLimitations: [],
        assumptions: [],
        unresolvedQuestions: [],
        recommendedNextSteps: [],
        provenance: { providedByUser: [], aiInferences: [], unknowns: [], needsValidation: [] },
      }).success,
    ).toBe(true);
    expect(blueprintNarrativePrompt.schema.safeParse({ executiveSummary: "s" }).success).toBe(false);
  });
});
