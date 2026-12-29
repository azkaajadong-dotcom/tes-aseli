import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { z } from "zod";
import { createHash } from "node:crypto";
import { resetServerEnvCache } from "@/lib/env/server";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { User } from "@supabase/supabase-js";
import { projectAssistantPrompt } from "@/prompts/assistant/project-assistant.prompt";
import { askAssistantSchema } from "@/schemas/assistant.schema";
import type { AssistantQuery } from "@/types/assistant";
import type { ProjectAssistantOutput } from "@/prompts/assistant/project-assistant.prompt";

/**
 * Unit tests for the Phase 4E project assistant service, request schema and
 * prompt contract, with mocked authorization, context, AI service and
 * repositories. Real DB/RLS/citation behaviour is covered in
 * tests/integration/api-assistant.test.ts.
 */

const requireProjectPermission = vi.fn();
const findIdeaById = vi.fn();
const prepareProjectContext = vi.fn();
const generateWithContext = vi.fn();
const beginIdempotentRequest = vi.fn();
const finishIdempotentRequest = vi.fn();
const submitAssistantQuery = vi.fn();
const listAssistantQueries = vi.fn();

vi.mock("@/lib/auth/authorization", () => ({
  requireProjectPermission: (...args: unknown[]) => requireProjectPermission(...args),
}));
vi.mock("@/repositories/idea.repository", () => ({
  findIdeaById: (...args: unknown[]) => findIdeaById(...args),
}));
vi.mock("@/services/ai-context.service", () => ({
  prepareProjectContext: (...args: unknown[]) => prepareProjectContext(...args),
}));
vi.mock("@/services/ai.service", () => ({
  generateWithContext: (...args: unknown[]) => generateWithContext(...args),
}));
vi.mock("@/services/ai-idempotency.service", () => ({
  hashRequestPayload: (payload: unknown) =>
    createHash("sha256").update(JSON.stringify(payload)).digest("hex"),
  beginIdempotentRequest: (...args: unknown[]) => beginIdempotentRequest(...args),
  finishIdempotentRequest: (...args: unknown[]) => finishIdempotentRequest(...args),
}));
vi.mock("@/repositories/assistant.repository", () => ({
  submitAssistantQuery: (...args: unknown[]) => submitAssistantQuery(...args),
  listAssistantQueries: (...args: unknown[]) => listAssistantQueries(...args),
}));

const user = { id: "user-1" } as User;
const supabase = {} as unknown as AppSupabaseClient;
const key = "assistant-key-1234567890";

const validOutput: ProjectAssistantOutput = {
  answer: "The project has one idea: a solar backpack.",
  citations: [{ sourceType: "idea", sourceId: "idea-1", note: "Stored idea" }],
  limitations: ["No validation evidence is recorded."],
  confidence: { level: "medium", rationale: "Based on the stored idea." },
};

const storedQuery: AssistantQuery = {
  id: "query-1",
  projectId: "project-1",
  ideaId: "idea-1",
  createdBy: "user-1",
  promptId: "assistant.project",
  promptVersion: "2.0.0",
  modelId: "vendor/model-a",
  requestGroupId: "group-1",
  corrected: false,
  validationStatus: "schema_validated",
  question: "What idea does this project contain?",
  output: validOutput,
  rejectedCitations: 0,
  contextIncluded: { project: 1, idea: 1 },
  contextTruncated: false,
  createdAt: "t",
};

const preparedContext = {
  projectId: "project-1",
  text: JSON.stringify({ sourceType: "idea", id: "idea-1", title: "Solar backpack" }),
  truncated: false,
  included: { project: 1, idea: 1 },
  authorizedSourceKeys: ["project:project-1", "idea:idea-1"],
};

function aiResult(overrides: Record<string, unknown> = {}) {
  return {
    data: validOutput,
    modelId: "vendor/model-a",
    usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
    corrected: false,
    requestGroupId: "group-1",
    rejectedCitations: 0,
    ...overrides,
  };
}

describe("askAssistantSchema", () => {
  it("accepts a trimmed question and optional ideaId, rejecting unknown fields and overlong input", () => {
    expect(askAssistantSchema.parse({ question: "  Hi  " })).toEqual({ question: "Hi" });
    const ideaId = "00000000-0000-4000-8000-000000000001";
    expect(askAssistantSchema.parse({ question: "Q", ideaId })).toEqual({ question: "Q", ideaId });
    expect(askAssistantSchema.safeParse({ question: "   " }).success).toBe(false);
    expect(askAssistantSchema.safeParse({ question: "x".repeat(4001) }).success).toBe(false);
    expect(askAssistantSchema.safeParse({ question: "Q", extra: true }).success).toBe(false);
    expect(askAssistantSchema.safeParse({ question: "Q", ideaId: "nope" }).success).toBe(false);
  });
});

describe("projectAssistantPrompt v2 schema", () => {
  it("requires confidence and bounds citation source types to context sections", () => {
    expect(projectAssistantPrompt.schema.safeParse(validOutput).success).toBe(true);
    expect(
      projectAssistantPrompt.schema.safeParse({
        ...validOutput,
        confidence: undefined,
      }).success,
    ).toBe(false);
    expect(
      projectAssistantPrompt.schema.safeParse({
        ...validOutput,
        citations: [{ sourceType: "other", sourceId: "x", note: "n" }],
      }).success,
    ).toBe(false);
    const json = JSON.stringify(z.toJSONSchema(projectAssistantPrompt.schema));
    expect(json).not.toContain("minLength");
    expect(json).not.toContain("maxLength");
    expect(json).not.toContain("maxItems");
    expect(json).toContain("confidence");
  });
});

describe("project assistant service (mocked)", () => {
  const original = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    resetServerEnvCache();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_example";
    requireProjectPermission.mockResolvedValue({ projectId: "project-1", userId: "user-1", role: "editor" });
    findIdeaById.mockResolvedValue({ id: "idea-1", projectId: "project-1" });
    prepareProjectContext.mockResolvedValue(preparedContext);
    generateWithContext.mockResolvedValue(aiResult());
    beginIdempotentRequest.mockResolvedValue({ state: "started", recordId: "idem-1", response: null });
    finishIdempotentRequest.mockResolvedValue(true);
    submitAssistantQuery.mockResolvedValue(storedQuery);
  });

  afterEach(() => {
    process.env = { ...original };
    resetServerEnvCache();
  });

  it("authorizes ai:invoke, uses bounded context and authorized source keys, and persists the validated answer", async () => {
    const { askProjectAssistant } = await import("@/services/assistant.service");
    const result = await askProjectAssistant(supabase, user, "project-1", {
      idempotencyKey: key,
      question: "What idea does this project contain?",
      ideaId: "idea-1",
    });

    expect(result.replay).toBe(false);
    expect(result.query).toBe(storedQuery);
    expect(requireProjectPermission).toHaveBeenCalledWith(
      supabase,
      user,
      "project-1",
      "ai:invoke",
    );
    expect(prepareProjectContext).toHaveBeenCalledWith(supabase, user, "project-1", {
      ideaId: "idea-1",
    });
    expect(beginIdempotentRequest).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({ scope: "assistant", key, projectId: "project-1" }),
    );
    expect(generateWithContext).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({
        task: "assistant",
        prompt: projectAssistantPrompt,
        question: "What idea does this project contain?",
        context: preparedContext.text,
        actor: { userId: "user-1", projectId: "project-1" },
        allowCorrectionRetry: true,
      }),
    );
    const aiArg = generateWithContext.mock.calls[0]![1] as { authorizedSourceKeys: Set<string> };
    expect([...aiArg.authorizedSourceKeys].sort()).toEqual(["idea:idea-1", "project:project-1"]);
    expect(submitAssistantQuery).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({
        projectId: "project-1",
        ideaId: "idea-1",
        promptId: "assistant.project",
        promptVersion: "2.0.0",
        modelId: "vendor/model-a",
        requestGroupId: "group-1",
        corrected: false,
        rejectedCitations: 0,
        contextIncluded: { project: 1, idea: 1 },
        contextTruncated: false,
      }),
    );
    expect(finishIdempotentRequest).toHaveBeenCalledWith(
      supabase,
      "idem-1",
      expect.objectContaining({ status: "completed", response: { query: storedQuery } }),
    );
  });

  it("rejects an idea that does not belong to the project with NOT_FOUND", async () => {
    const { askProjectAssistant } = await import("@/services/assistant.service");
    findIdeaById.mockResolvedValueOnce({ id: "idea-2", projectId: "other-project" });
    await expect(
      askProjectAssistant(supabase, user, "project-1", {
        idempotencyKey: key,
        question: "Q",
        ideaId: "idea-2",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(prepareProjectContext).not.toHaveBeenCalled();
    expect(generateWithContext).not.toHaveBeenCalled();

    findIdeaById.mockResolvedValueOnce(null);
    await expect(
      askProjectAssistant(supabase, user, "project-1", {
        idempotencyKey: key,
        question: "Q",
        ideaId: "missing",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("replays a completed idempotency key without calling the AI or persisting again", async () => {
    const { askProjectAssistant } = await import("@/services/assistant.service");
    beginIdempotentRequest.mockResolvedValue({
      state: "completed",
      recordId: "idem-1",
      response: { query: storedQuery },
    });
    const result = await askProjectAssistant(supabase, user, "project-1", {
      idempotencyKey: key,
      question: "What idea does this project contain?",
    });
    expect(result.replay).toBe(true);
    expect(result.query).toBe(storedQuery);
    expect(generateWithContext).not.toHaveBeenCalled();
    expect(submitAssistantQuery).not.toHaveBeenCalled();
  });

  it("maps in-progress and conflicting idempotency states to CONFLICT", async () => {
    const { askProjectAssistant } = await import("@/services/assistant.service");
    beginIdempotentRequest.mockResolvedValueOnce({ state: "in_progress", recordId: "idem-1", response: null });
    await expect(
      askProjectAssistant(supabase, user, "project-1", { idempotencyKey: key, question: "Q" }),
    ).rejects.toMatchObject({ code: "CONFLICT" });

    beginIdempotentRequest.mockResolvedValueOnce({ state: "conflict", recordId: "idem-1", response: null });
    await expect(
      askProjectAssistant(supabase, user, "project-1", { idempotencyKey: key, question: "Q" }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(generateWithContext).not.toHaveBeenCalled();
  });

  it("rejects invalid bounded output without persisting and marks idempotency failed", async () => {
    const { askProjectAssistant } = await import("@/services/assistant.service");
    generateWithContext.mockResolvedValueOnce(aiResult({ data: { ...validOutput, answer: "  " } }));
    await expect(
      askProjectAssistant(supabase, user, "project-1", { idempotencyKey: key, question: "Q" }),
    ).rejects.toMatchObject({ code: "AI_INVALID_OUTPUT" });
    expect(submitAssistantQuery).not.toHaveBeenCalled();
    expect(finishIdempotentRequest).toHaveBeenCalledWith(
      supabase,
      "idem-1",
      expect.objectContaining({ status: "failed", errorCode: "AI_INVALID_OUTPUT" }),
    );
  });

  it("rejects oversized input before any idempotency claim or provider call", async () => {
    const { askProjectAssistant } = await import("@/services/assistant.service");
    process.env.AI_MAX_INPUT_CHARS = "100";
    resetServerEnvCache();
    await expect(
      askProjectAssistant(supabase, user, "project-1", { idempotencyKey: key, question: "Q" }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(beginIdempotentRequest).not.toHaveBeenCalled();
    expect(generateWithContext).not.toHaveBeenCalled();
  });

  it("surfaces persistence failure without completing the idempotency record", async () => {
    const { askProjectAssistant } = await import("@/services/assistant.service");
    const { AppError } = await import("@/lib/errors/app-error");
    submitAssistantQuery.mockRejectedValueOnce(new AppError("INTERNAL_ERROR", "A database error occurred"));
    await expect(
      askProjectAssistant(supabase, user, "project-1", { idempotencyKey: key, question: "Q" }),
    ).rejects.toMatchObject({ code: "INTERNAL_ERROR" });
    expect(
      finishIdempotentRequest.mock.calls.some(
        (call) => (call[2] as { status?: string }).status === "completed",
      ),
    ).toBe(false);
  });

  it("lists project history after checking content:read", async () => {
    const { listAssistantQueriesForProject } = await import("@/services/assistant.service");
    listAssistantQueries.mockResolvedValue({ queries: [storedQuery], total: 1 });
    const result = await listAssistantQueriesForProject(supabase, user, "project-1", {
      page: 1,
      pageSize: 20,
      order: "desc",
    });
    expect(requireProjectPermission).toHaveBeenCalledWith(supabase, user, "project-1", "content:read");
    expect(listAssistantQueries).toHaveBeenCalledWith(supabase, "project-1", {
      page: 1,
      pageSize: 20,
      order: "desc",
    });
    expect(result.total).toBe(1);
  });
});
