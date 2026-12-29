import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { resetServerEnvCache } from "@/lib/env/server";
import {
  getModelCapabilities,
  resolveModelForTask,
  resolveModelForTier,
  TASK_TIER_MAP,
} from "@/lib/nexrouter/models";
import { DEFAULT_MODEL_CAPABILITIES } from "@/lib/nexrouter/types";

const BASE_ENV = {
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_example",
};

const MODEL_ENV_KEYS = [
  "NEXROUTER_MODEL",
  "NEXROUTER_MODEL_FAST",
  "NEXROUTER_MODEL_BALANCED",
  "NEXROUTER_MODEL_REASONING",
  "NEXROUTER_MODEL_ECONOMY",
  "NEXROUTER_MODEL_STANDARD",
  "NEXROUTER_MODEL_IDEA_ANALYSIS",
  "NEXROUTER_MODEL_PROBLEM_IDENTIFICATION",
  "NEXROUTER_MODEL_IDEA_DNA",
  "NEXROUTER_MODEL_REFERENCE_EXTRACTION",
  "NEXROUTER_MODEL_REFERENCE_DISCOVERY",
  "NEXROUTER_MODEL_ELEMENT_TRANSFORMATION",
  "NEXROUTER_MODEL_CONCEPT_GENERATION",
  "NEXROUTER_MODEL_CONCEPT_COMPARISON",
  "NEXROUTER_MODEL_BLUEPRINT_GENERATION",
  "NEXROUTER_MODEL_EVALUATION_SUGGESTION",
  "NEXROUTER_MODEL_ASSISTANT",
  "NEXROUTER_FALLBACK_MODEL",
  "NEXROUTER_MODEL_CAPABILITIES",
] as const;

describe("model registry and task routing", () => {
  const original = { ...process.env };

  beforeEach(() => {
    resetServerEnvCache();
    for (const key of MODEL_ENV_KEYS) delete process.env[key];
    process.env.NEXT_PUBLIC_SUPABASE_URL = BASE_ENV.NEXT_PUBLIC_SUPABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY =
      BASE_ENV.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  });

  afterEach(() => {
    process.env = { ...original };
    resetServerEnvCache();
  });

  it("maps tasks to tiers", () => {
    expect(TASK_TIER_MAP.idea_analysis).toBe("balanced");
    expect(TASK_TIER_MAP.problem_identification).toBe("balanced");
    expect(TASK_TIER_MAP.idea_dna).toBe("balanced");
    expect(TASK_TIER_MAP.reference_extraction).toBe("balanced");
    expect(TASK_TIER_MAP.reference_discovery).toBe("balanced");
    expect(TASK_TIER_MAP.element_transformation).toBe("balanced");
    expect(TASK_TIER_MAP.concept_generation).toBe("balanced");
    expect(TASK_TIER_MAP.concept_comparison).toBe("balanced");
    expect(TASK_TIER_MAP.blueprint_generation).toBe("balanced");
    expect(TASK_TIER_MAP.evaluation_suggestion).toBe("balanced");
    expect(TASK_TIER_MAP.assistant).toBe("balanced");
  });

  it("throws when no model is configured for a task", () => {
    expect(() => resolveModelForTask("idea_analysis")).toThrow(/AI model is not configured/);
  });

  it("resolves task override before tier model", () => {
    process.env.NEXROUTER_MODEL_BALANCED = "tier/balanced";
    process.env.NEXROUTER_MODEL_IDEA_ANALYSIS = "task/idea";
    process.env.NEXROUTER_MODEL_PROBLEM_IDENTIFICATION = "task/problem";
    process.env.NEXROUTER_MODEL_IDEA_DNA = "task/dna";
    expect(resolveModelForTask("idea_analysis").modelId).toBe("task/idea");
    expect(resolveModelForTask("problem_identification").modelId).toBe("task/problem");
    expect(resolveModelForTask("idea_dna").modelId).toBe("task/dna");
    expect(resolveModelForTask("concept_generation").modelId).toBe("tier/balanced");
  });

  it("resolves tier models and legacy aliases", () => {
    process.env.NEXROUTER_MODEL_FAST = "tier/fast";
    process.env.NEXROUTER_MODEL_BALANCED = "tier/balanced";
    process.env.NEXROUTER_MODEL_REASONING = "tier/reasoning";
    expect(resolveModelForTier("fast").modelId).toBe("tier/fast");
    expect(resolveModelForTier("balanced").modelId).toBe("tier/balanced");
    expect(resolveModelForTier("reasoning").modelId).toBe("tier/reasoning");

    delete process.env.NEXROUTER_MODEL_FAST;
    process.env.NEXROUTER_MODEL_ECONOMY = "legacy/economy";
    resetServerEnvCache();
    expect(resolveModelForTier("fast").modelId).toBe("legacy/economy");
  });

  it("falls back to NEXROUTER_MODEL when no tier is set", () => {
    process.env.NEXROUTER_MODEL = "single/model";
    expect(resolveModelForTask("assistant").modelId).toBe("single/model");
  });

  it("exposes an explicit fallback model only when configured and different", () => {
    process.env.NEXROUTER_MODEL_BALANCED = "tier/balanced";
    expect(resolveModelForTask("idea_analysis").fallbackModel).toBeNull();
    process.env.NEXROUTER_FALLBACK_MODEL = "fallback/model";
    resetServerEnvCache();
    expect(resolveModelForTask("idea_analysis").fallbackModel).toBe("fallback/model");
    process.env.NEXROUTER_FALLBACK_MODEL = "tier/balanced";
    resetServerEnvCache();
    expect(resolveModelForTask("idea_analysis").fallbackModel).toBeNull();
  });

  it("returns conservative default capabilities for unknown models", () => {
    expect(getModelCapabilities("anything")).toEqual(DEFAULT_MODEL_CAPABILITIES);
  });

  it("merges per-model capability overrides from NEXROUTER_MODEL_CAPABILITIES", () => {
    process.env.NEXROUTER_MODEL_CAPABILITIES = JSON.stringify({
      "vendor/m": { structuredOutputs: true, temperature: false, maxTokensParam: "max_tokens" },
    });
    resetServerEnvCache();
    expect(getModelCapabilities("vendor/m")).toEqual({
      structuredOutputs: true,
      jsonMode: true,
      temperature: false,
      maxTokensParam: "max_tokens",
    });
    expect(getModelCapabilities("other/model")).toEqual(DEFAULT_MODEL_CAPABILITIES);
  });
});
