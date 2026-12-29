import type { TokenUsage } from "@/lib/nexrouter/types";

/**
 * Normalize provider-reported token usage.
 *
 * Different OpenAI-compatible providers return slightly different shapes:
 * Chat Completions uses prompt_tokens/completion_tokens/total_tokens, while
 * some Responses-style payloads use input_tokens/output_tokens. Missing or
 * non-numeric values are stored as null — never invented.
 */
export function normalizeTokenUsage(raw: unknown): TokenUsage {
  const usage = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;

  const input = firstNumber(usage, ["prompt_tokens", "input_tokens"]);
  const output = firstNumber(usage, ["completion_tokens", "output_tokens"]);
  let total = firstNumber(usage, ["total_tokens"]);
  if (total === null && input !== null && output !== null) {
    // Only sum when the provider omitted total; this is arithmetic, not invention.
    total = input + output;
  }

  const promptDetails = asRecord(usage.prompt_tokens_details);
  const completionDetails = asRecord(usage.completion_tokens_details);
  const cached = firstNumber(promptDetails, ["cached_tokens"]);
  const reasoning = firstNumber(completionDetails, ["reasoning_tokens"]);

  return {
    inputTokens: input,
    outputTokens: output,
    totalTokens: total,
    ...(cached !== null ? { cachedInputTokens: cached } : {}),
    ...(reasoning !== null ? { reasoningTokens: reasoning } : {}),
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

function firstNumber(
  record: Record<string, unknown>,
  keys: string[],
): number | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
      return Math.trunc(value);
    }
  }
  return null;
}

export function emptyUsage(): TokenUsage {
  return { inputTokens: null, outputTokens: null, totalTokens: null };
}
