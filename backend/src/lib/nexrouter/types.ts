/**
 * Shared types for the centralized NexRouter infrastructure.
 *
 * Chat Completions request/response shapes follow the OpenAI-compatible
 * protocol. All prompt content is server-side only.
 */

export type TaskTier = "fast" | "balanced" | "reasoning";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface TokenUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  cachedInputTokens?: number | null;
  reasoningTokens?: number | null;
}

export interface ModelCapabilities {
  /** Whether the model supports `response_format: json_schema`. */
  structuredOutputs: boolean;
  /** Whether the model supports `response_format: json_object`. */
  jsonMode: boolean;
  /** Whether the model accepts a `temperature` parameter. */
  temperature: boolean;
  /** Parameter name for the output cap. */
  maxTokensParam: "max_completion_tokens" | "max_tokens";
}

/** Conservative default capability profile when no override is configured. */
export const DEFAULT_MODEL_CAPABILITIES: ModelCapabilities = {
  structuredOutputs: false,
  jsonMode: true,
  temperature: true,
  maxTokensParam: "max_completion_tokens",
};

export type RequestStatus =
  | "success"
  | "error"
  | "timeout"
  | "rate_limited"
  | "invalid_output";

/** One provider HTTP attempt (retry / fallback included). */
export interface ProviderAttemptRecord {
  attemptIndex: number;
  model: string;
  status: RequestStatus;
  usage: TokenUsage;
  providerRequestId: string | null;
  durationMs: number;
  retryCount: number;
  fallbackUsed: boolean;
  fallbackFromModel: string | null;
  errorCode: string | null;
  finishReason: string | null;
  /** Opaque id of the provider account that served this attempt. */
  providerAccountId: string;
  /** True when this attempt was made after an account failover (Phase B). */
  accountFailoverUsed: boolean;
  /** Account id this attempt failed over from, when accountFailoverUsed. */
  accountFailoverFrom: string | null;
}

export interface UsageRecordInput {
  userId: string;
  projectId: string | null;
  featureName: string;
  taskTier: TaskTier;
  modelId: string;
  promptId: string;
  promptVersion: string;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  durationMs: number;
  status: RequestStatus;
  retryCount: number;
  fallbackUsed: boolean;
  fallbackFromModel: string | null;
  estimatedCost: number | null;
  pricingVersion: string | null;
  providerRequestId: string | null;
  errorCode: string | null;
  /** Logical request group; one row per provider attempt shares this id. */
  requestGroupId: string | null;
  attemptIndex: number;
  providerAccountId: string | null;
  accountFailoverUsed: boolean;
  accountFailoverFrom: string | null;
}
