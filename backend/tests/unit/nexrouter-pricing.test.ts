import { describe, expect, it, beforeEach, afterEach } from "vitest";
import {
  estimateBudgetReservation,
  estimateCost,
  estimateInputTokens,
  getModelPricing,
  getPricingVersion,
} from "@/lib/nexrouter/pricing";
import { resetServerEnvCache } from "@/lib/env/server";

const BASE_ENV = {
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_example",
};

const PRICING = JSON.stringify({
  version: "2026-01",
  effectiveDate: "2026-01-01",
  currency: "USD",
  models: {
    "vendor/cheap": { inputPerMillion: 1, outputPerMillion: 2 },
    "vendor/cached": { inputPerMillion: 10, outputPerMillion: 30, cachedInputPerMillion: 2.5 },
  },
});

describe("cost estimation", () => {
  const original = { ...process.env };

  beforeEach(() => {
    resetServerEnvCache();
    process.env.NEXT_PUBLIC_SUPABASE_URL = BASE_ENV.NEXT_PUBLIC_SUPABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY =
      BASE_ENV.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    process.env.NEXROUTER_PRICING = PRICING;
  });

  afterEach(() => {
    process.env = { ...original };
    resetServerEnvCache();
  });

  it("computes (input * inputPrice + output * outputPrice) / 1_000_000", () => {
    const result = estimateCost({
      modelId: "vendor/cheap",
      inputTokens: 1_000_000,
      outputTokens: 500_000,
    });
    // 1M * $1 + 0.5M * $2 = $2
    expect(result.estimatedCost).toBe(2);
    expect(result.pricingVersion).toBe("2026-01");
  });

  it("returns null for unknown models and still reports the pricing version", () => {
    const result = estimateCost({ modelId: "vendor/unknown", inputTokens: 10, outputTokens: 5 });
    expect(result.estimatedCost).toBeNull();
    expect(result.pricingVersion).toBe("2026-01");
  });

  it("returns null when token counts are missing", () => {
    expect(
      estimateCost({ modelId: "vendor/cheap", inputTokens: null, outputTokens: 5 }).estimatedCost,
    ).toBeNull();
    expect(
      estimateCost({ modelId: "vendor/cheap", inputTokens: 5, outputTokens: null }).estimatedCost,
    ).toBeNull();
  });

  it("uses the cached input rate for cached tokens when pricing defines it", () => {
    // 1M input, 400k cached: 600k * $10 + 400k * $2.5 + 0 output = $6 + $1 = $7
    const result = estimateCost({
      modelId: "vendor/cached",
      inputTokens: 1_000_000,
      outputTokens: 0,
      cachedInputTokens: 400_000,
    });
    expect(result.estimatedCost).toBe(7);
  });

  it("bills cached tokens at the standard input rate when no cached rate exists", () => {
    const result = estimateCost({
      modelId: "vendor/cheap",
      inputTokens: 1_000_000,
      outputTokens: 0,
      cachedInputTokens: 400_000,
    });
    expect(result.estimatedCost).toBe(1);
  });

  it("returns null when no pricing is configured or JSON is invalid", () => {
    delete process.env.NEXROUTER_PRICING;
    resetServerEnvCache();
    expect(
      estimateCost({ modelId: "vendor/cheap", inputTokens: 10, outputTokens: 5 }),
    ).toEqual({ estimatedCost: null, pricingVersion: null });

    process.env.NEXROUTER_PRICING = "{not json";
    resetServerEnvCache();
    expect(
      estimateCost({ modelId: "vendor/cheap", inputTokens: 10, outputTokens: 5 }),
    ).toEqual({ estimatedCost: null, pricingVersion: null });
  });

  it("getModelPricing returns the entry for a known model and null otherwise", () => {
    expect(getModelPricing("vendor/cheap")).toEqual({ inputPerMillion: 1, outputPerMillion: 2 });
    expect(getModelPricing("vendor/missing")).toBeNull();
    expect(getPricingVersion()).toBe("2026-01");
  });

  it("estimateInputTokens is Unicode-aware and conservative for non-ASCII text", () => {
    // 4 ASCII chars per token + 16 overhead.
    expect(estimateInputTokens("aaaaaaaa")).toBe(2 + 16);
    // 10 CJK chars: 2 tokens each + 16 overhead (far more than ASCII per char).
    expect(estimateInputTokens("创新平台创意演化系统")).toBe(10 * 2 + 16);
    // Astral (emoji) code points cost more than BMP non-ASCII.
    expect(estimateInputTokens("😀😀")).toBe(2 * 4 + 16);
    // Structured-output framing adds overhead.
    expect(estimateInputTokens("aaaaaaaa", { structuredOutput: true })).toBe(2 + 16 + 64);
    // Never below 1 even for empty input.
    expect(estimateInputTokens("")).toBeGreaterThanOrEqual(1);
  });

  it("estimateInputTokens charges non-English text more than the same-length ASCII", () => {
    const ascii = "a".repeat(400);
    const cjk = "创".repeat(400);
    expect(estimateInputTokens(cjk)).toBeGreaterThan(estimateInputTokens(ascii));
  });

  it("estimateBudgetReservation covers retries, fallback and correction invocations", () => {
    // 4000 ASCII chars -> 1000 + 16 = 1016 input tokens; maxOut 100.
    // vendor/cached: per attempt (1016*10 + 100*30)/1e6 = 0.01316
    // vendor/cheap: per attempt (1016*1 + 100*2)/1e6 = 0.001216
    const one = estimateBudgetReservation({
      primaryModel: "vendor/cached",
      fallbackModel: null,
      maxRetries: 1,
      inputText: "a".repeat(4000),
      maxOutputTokens: 100,
      invocations: 1,
    });
    expect(one?.pricingVersion).toBe("2026-01");
    expect(one?.reservedCostUsd).toBe(Math.ceil(0.01316 * 2 * 1_000_000) / 1_000_000);

    const withFallback = estimateBudgetReservation({
      primaryModel: "vendor/cached",
      fallbackModel: "vendor/cheap",
      maxRetries: 1,
      inputText: "a".repeat(4000),
      maxOutputTokens: 100,
      invocations: 2,
    });
    const perInvocation = 0.01316 * 2 + 0.001216;
    expect(withFallback?.reservedCostUsd).toBe(Math.ceil(perInvocation * 2 * 1_000_000) / 1_000_000);
  });

  it("estimateBudgetReservation reserves more for non-English text than ASCII of the same length", () => {
    const ascii = estimateBudgetReservation({
      primaryModel: "vendor/cheap",
      fallbackModel: null,
      maxRetries: 0,
      inputText: "a".repeat(400),
      maxOutputTokens: 50,
    });
    const cjk = estimateBudgetReservation({
      primaryModel: "vendor/cheap",
      fallbackModel: null,
      maxRetries: 0,
      inputText: "创".repeat(400),
      maxOutputTokens: 50,
    });
    expect(cjk!.reservedCostUsd).toBeGreaterThan(ascii!.reservedCostUsd);
  });

  it("estimateBudgetReservation returns null when the primary or fallback model is unpriced", () => {
    expect(
      estimateBudgetReservation({
        primaryModel: "vendor/unknown",
        fallbackModel: null,
        maxRetries: 0,
        inputText: "a".repeat(100),
        maxOutputTokens: 10,
      }),
    ).toBeNull();
    expect(
      estimateBudgetReservation({
        primaryModel: "vendor/cheap",
        fallbackModel: "vendor/unknown-fallback",
        maxRetries: 0,
        inputText: "a".repeat(100),
        maxOutputTokens: 10,
      }),
    ).toBeNull();
  });
});
