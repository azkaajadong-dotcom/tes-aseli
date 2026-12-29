import { describe, expect, it } from "vitest";
import { normalizeTokenUsage } from "@/lib/nexrouter/usage";

describe("normalizeTokenUsage", () => {
  it("normalizes Chat Completions prompt/completion fields", () => {
    expect(
      normalizeTokenUsage({ prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }),
    ).toEqual({ inputTokens: 10, outputTokens: 5, totalTokens: 15 });
  });

  it("normalizes Responses-style input/output fields", () => {
    expect(normalizeTokenUsage({ input_tokens: 7, output_tokens: 3, total_tokens: 10 })).toEqual({
      inputTokens: 7,
      outputTokens: 3,
      totalTokens: 10,
    });
  });

  it("derives total only when both counts exist and total is missing", () => {
    expect(normalizeTokenUsage({ prompt_tokens: 4, completion_tokens: 6 })).toEqual({
      inputTokens: 4,
      outputTokens: 6,
      totalTokens: 10,
    });
    expect(normalizeTokenUsage({ prompt_tokens: 4 })).toEqual({
      inputTokens: 4,
      outputTokens: null,
      totalTokens: null,
    });
  });

  it("stores null for missing or invalid values instead of inventing numbers", () => {
    expect(normalizeTokenUsage(undefined)).toEqual({
      inputTokens: null,
      outputTokens: null,
      totalTokens: null,
    });
    expect(normalizeTokenUsage({ prompt_tokens: -1, completion_tokens: "5" })).toEqual({
      inputTokens: null,
      outputTokens: null,
      totalTokens: null,
    });
  });

  it("captures cached input and reasoning token details when present", () => {
    const usage = normalizeTokenUsage({
      prompt_tokens: 100,
      completion_tokens: 20,
      total_tokens: 120,
      prompt_tokens_details: { cached_tokens: 40 },
      completion_tokens_details: { reasoning_tokens: 8 },
    });
    expect(usage.cachedInputTokens).toBe(40);
    expect(usage.reasoningTokens).toBe(8);
  });
});
