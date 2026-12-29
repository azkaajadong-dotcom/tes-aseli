import { describe, it, expect } from "vitest";

/**
 * Live NexRouter provider test.
 *
 * Runs ONLY when a real NexRouter API key and model ID are configured in the
 * local environment:
 *   NEXROUTER_API_KEY, NEXROUTER_MODEL_BALANCED (or NEXROUTER_MODEL)
 *
 * Default: skips with an explicit "NOT RUN" notice (no credentials → no live
 * call; never claim a live success from mocked tests).
 * When KARSAVENA_LIVE_AI=1 is set, missing credentials are a hard failure.
 *
 * This test never prints credentials.
 */

const LIVE = process.env.KARSAVENA_LIVE_AI === "1";
const hasKey = Boolean(process.env.NEXROUTER_API_KEY);
const hasModel = Boolean(
  process.env.NEXROUTER_MODEL_BALANCED ?? process.env.NEXROUTER_MODEL,
);

if (LIVE && (!hasKey || !hasModel)) {
  throw new Error(
    "KARSAVENA_LIVE_AI=1 but NEXROUTER_API_KEY and/or a balanced model ID " +
      "(NEXROUTER_MODEL_BALANCED or NEXROUTER_MODEL) are not configured.",
  );
}

const canRun = hasKey && hasModel;

if (!canRun && !LIVE) {
  // Explicitly report NOT RUN so it is never mistaken for a passing live check.
  console.warn(
    "[live-ai] NOT RUN: NEXROUTER_API_KEY and a model ID are not configured; " +
      "skipping live NexRouter verification.",
  );
}

describe.skipIf(!canRun)("live NexRouter verification", () => {
  it("performs a minimal chat completion and returns normalized usage", async () => {
    const { createChatCompletion } = await import("@/lib/nexrouter/client");
    const { getNexRouterConfig } = await import("@/lib/nexrouter/config");

    const config = getNexRouterConfig();
    expect(config.apiKey).toBeTruthy();
    const model = process.env.NEXROUTER_MODEL_BALANCED ?? process.env.NEXROUTER_MODEL!;

    const result = await createChatCompletion({
      model,
      messages: [
        { role: "system", content: "Reply with the single word: OK" },
        { role: "user", content: "Say OK." },
      ],
      maxOutputTokens: 16,
      temperature: 0,
    });

    expect(result.content.trim().length).toBeGreaterThan(0);
    expect(result.usage.inputTokens).not.toBeNull();
    expect(result.usage.outputTokens).not.toBeNull();
  }, 60000);
});
