import "server-only";
import { getServerEnv } from "@/lib/env/server";
import { AppError } from "@/lib/errors/app-error";
import {
  DEFAULT_MODEL_CAPABILITIES,
  type ModelCapabilities,
  type TaskTier,
} from "@/lib/nexrouter/types";
import type { AiTask } from "@/lib/nexrouter/config";

/**
 * Centralized model registry and task-based routing.
 *
 * Model IDs are never hardcoded: they come from environment variables chosen
 * by the project owner. Resolution order for a task:
 *   1. task-specific override (NEXROUTER_MODEL_<TASK>)
 *   2. tier model (NEXROUTER_MODEL_FAST | _BALANCED | _REASONING)
 *   3. legacy tier aliases (_ECONOMY -> fast, _STANDARD -> balanced)
 *   4. NEXROUTER_MODEL (single-model fallback)
 *
 * An explicitly configured NEXROUTER_FALLBACK_MODEL is used at most once on a
 * retryable failure; no automatic cross-model switching otherwise.
 */

/** Default task -> tier mapping (configurable at the routing level only). */
export const TASK_TIER_MAP: Record<AiTask, TaskTier> = {
  idea_analysis: "balanced",
  problem_identification: "balanced",
  idea_dna: "balanced",
  reference_extraction: "balanced",
  reference_discovery: "balanced",
  element_transformation: "balanced",
  concept_generation: "balanced",
  concept_comparison: "balanced",
  blueprint_generation: "balanced",
  evaluation_suggestion: "balanced",
  assistant: "balanced",
};

const TASK_ENV_OVERRIDE: Record<AiTask, keyof ReturnType<typeof getServerEnv>> = {
  idea_analysis: "NEXROUTER_MODEL_IDEA_ANALYSIS",
  problem_identification: "NEXROUTER_MODEL_PROBLEM_IDENTIFICATION",
  idea_dna: "NEXROUTER_MODEL_IDEA_DNA",
  reference_extraction: "NEXROUTER_MODEL_REFERENCE_EXTRACTION",
  reference_discovery: "NEXROUTER_MODEL_REFERENCE_DISCOVERY",
  element_transformation: "NEXROUTER_MODEL_ELEMENT_TRANSFORMATION",
  concept_generation: "NEXROUTER_MODEL_CONCEPT_GENERATION",
  concept_comparison: "NEXROUTER_MODEL_CONCEPT_COMPARISON",
  blueprint_generation: "NEXROUTER_MODEL_BLUEPRINT_GENERATION",
  evaluation_suggestion: "NEXROUTER_MODEL_EVALUATION_SUGGESTION",
  assistant: "NEXROUTER_MODEL_ASSISTANT",
};

const TIER_ENV: Record<TaskTier, Array<keyof ReturnType<typeof getServerEnv>>> = {
  fast: ["NEXROUTER_MODEL_FAST", "NEXROUTER_MODEL_ECONOMY", "NEXROUTER_MODEL"],
  balanced: ["NEXROUTER_MODEL_BALANCED", "NEXROUTER_MODEL_STANDARD", "NEXROUTER_MODEL"],
  reasoning: ["NEXROUTER_MODEL_REASONING", "NEXROUTER_MODEL"],
};

export interface ResolvedModel {
  modelId: string;
  tier: TaskTier;
  fallbackModel: string | null;
}

export class ModelNotConfiguredError extends AppError {
  constructor(task: AiTask, tier: TaskTier) {
    super(
      "AI_UNAVAILABLE",
      "AI model is not configured for this task",
      { cause: { task, tier } },
    );
    this.name = "ModelNotConfiguredError";
  }
}

export function resolveModelForTask(task: AiTask): ResolvedModel {
  const env = getServerEnv();
  const tier = TASK_TIER_MAP[task];

  const override = env[TASK_ENV_OVERRIDE[task]];
  let modelId: string | undefined =
    typeof override === "string" && override.length > 0 ? override : undefined;

  if (!modelId) {
    for (const key of TIER_ENV[tier]) {
      const value = env[key];
      if (typeof value === "string" && value.length > 0) {
        modelId = value;
        break;
      }
    }
  }

  if (!modelId) {
    throw new ModelNotConfiguredError(task, tier);
  }

  const fallback = env.NEXROUTER_FALLBACK_MODEL ?? null;
  return {
    modelId,
    tier,
    fallbackModel: fallback && fallback !== modelId ? fallback : null,
  };
}

/** Resolve a model by explicit tier (used by generic infrastructure calls). */
export function resolveModelForTier(tier: TaskTier): ResolvedModel {
  const env = getServerEnv();
  let modelId: string | undefined;
  for (const key of TIER_ENV[tier]) {
    const value = env[key];
    if (typeof value === "string" && value.length > 0) {
      modelId = value;
      break;
    }
  }
  if (!modelId) {
    throw new ModelNotConfiguredError("assistant", tier);
  }
  const fallback = env.NEXROUTER_FALLBACK_MODEL ?? null;
  return {
    modelId,
    tier,
    fallbackModel: fallback && fallback !== modelId ? fallback : null,
  };
}

/**
 * Capabilities for a model. Unknown models get conservative defaults
 * (no structured-outputs assumption, temperature enabled). Owners can supply
 * per-model overrides via NEXROUTER_MODEL_CAPABILITIES (JSON object).
 */
export function getModelCapabilities(modelId: string): ModelCapabilities {
  const env = getServerEnv();
  if (!env.NEXROUTER_MODEL_CAPABILITIES) return DEFAULT_MODEL_CAPABILITIES;

  let parsed: unknown;
  try {
    parsed = JSON.parse(env.NEXROUTER_MODEL_CAPABILITIES);
  } catch {
    return DEFAULT_MODEL_CAPABILITIES;
  }
  if (typeof parsed !== "object" || parsed === null) return DEFAULT_MODEL_CAPABILITIES;

  const entry = (parsed as Record<string, unknown>)[modelId];
  if (typeof entry !== "object" || entry === null) return DEFAULT_MODEL_CAPABILITIES;

  const override = entry as Partial<ModelCapabilities>;
  const merged: ModelCapabilities = { ...DEFAULT_MODEL_CAPABILITIES, ...override };
  if (merged.maxTokensParam !== "max_tokens" && merged.maxTokensParam !== "max_completion_tokens") {
    merged.maxTokensParam = DEFAULT_MODEL_CAPABILITIES.maxTokensParam;
  }
  return merged;
}
