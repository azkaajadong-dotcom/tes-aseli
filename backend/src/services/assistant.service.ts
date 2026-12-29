import "server-only";
import type { User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { requireProjectPermission } from "@/lib/auth/authorization";
import { AppError, conflict, notFound, validationError } from "@/lib/errors/app-error";
import { translateIntegrityError } from "@/lib/errors/database";
import { getAiLimits } from "@/lib/nexrouter/config";
import { projectAssistantOutputSchema, projectAssistantPrompt } from "@/prompts/assistant/project-assistant.prompt";
import { findIdeaById } from "@/repositories/idea.repository";
import { prepareProjectContext } from "@/services/ai-context.service";
import { generateWithContext } from "@/services/ai.service";
import {
  beginIdempotentRequest,
  finishIdempotentRequest,
  hashRequestPayload,
} from "@/services/ai-idempotency.service";
import {
  listAssistantQueries,
  submitAssistantQuery,
} from "@/repositories/assistant.repository";
import type {
  AskAssistantInput,
  ListAssistantQueriesQuery,
} from "@/schemas/assistant.schema";
import type {
  AssistantAnswerResult,
  AssistantQueryListResult,
} from "@/types/assistant";

/**
 * Project AI assistant service (Phase 4E).
 *
 * Flow for one question:
 *  1. Authorize: `ai:invoke` (owner/admin/editor) on the project. The caller's
 *     RLS-scoped client is used for the context query, so no cross-project data
 *     can be retrieved.
 *  2. Prepare a bounded, source-identified project context (ideally focused on
 *     one idea) and the set of authorized source keys actually included.
 *  3. Claim the required idempotency key (scope `assistant`) bound to the
 *     caller, project, idea, question and prompt version.
 *  4. Call the centralized generateWithContext (preflight → quota/budget →
 *     provider → attempt ledger → one correction attempt → citation
 *     validation against the authorized source keys).
 *  5. Bound-validate the final output; persist an immutable assistant_queries
 *     row (validated answer, citations kept, rejected count, context summary)
 *     through the SECURITY DEFINER RPC.
 *  6. Complete the idempotency record; failures mark it failed for retry.
 */

export interface AskAssistantServiceInput extends AskAssistantInput {
  idempotencyKey: string;
}

const ASSISTANT_SCOPE = "assistant";

export async function askProjectAssistant(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  input: AskAssistantServiceInput,
): Promise<AssistantAnswerResult> {
  await requireProjectPermission(supabase, user, projectId, "ai:invoke");

  // Context is built with the caller's RLS client; an idea from another
  // project must not be silently ignored, so validate it explicitly first.
  if (input.ideaId) {
    const idea = await findIdeaById(supabase, input.ideaId);
    if (!idea || idea.projectId !== projectId) throw notFound("Idea");
  }

  const prepared = await prepareProjectContext(supabase, user, projectId, {
    ideaId: input.ideaId ?? null,
  });
  const authorizedSourceKeys = new Set(prepared.authorizedSourceKeys);
  const limits = getAiLimits();

  // The bounded context plus the question must fit the configured AI input
  // limit before any paid work or idempotency claim happens.
  if (
    projectAssistantPrompt.system.length + prepared.text.length + input.question.length >
    limits.maxInputChars
  ) {
    throw validationError([
      { path: "question", message: "Assistant input exceeds the configured AI input limit" },
    ]);
  }

  const requestHash = hashRequestPayload({
    task: "assistant",
    projectId,
    ideaId: input.ideaId ?? null,
    promptId: projectAssistantPrompt.id,
    promptVersion: projectAssistantPrompt.version,
    question: input.question,
  });
  const begin = await beginIdempotentRequest(supabase, {
    userId: user.id,
    projectId,
    scope: ASSISTANT_SCOPE,
    key: input.idempotencyKey,
    requestHash,
    leaseSeconds: limits.reservationLeaseSeconds,
  });

  if (begin.state === "completed") {
    return { ...(begin.response as Omit<AssistantAnswerResult, "replay">), replay: true };
  }
  if (begin.state === "in_progress") {
    throw conflict("An identical assistant request is already in progress");
  }
  if (begin.state === "conflict") {
    throw conflict("Idempotency key was already used with a different request");
  }

  try {
    const result = await generateWithContext(supabase, {
      task: "assistant",
      prompt: projectAssistantPrompt,
      actor: { userId: user.id, projectId },
      question: input.question,
      context: prepared.text,
      authorizedSourceKeys,
      allowCorrectionRetry: true,
    });

    const bounded = projectAssistantOutputSchema.safeParse(result.data);
    if (!bounded.success) {
      throw new AppError(
        "AI_INVALID_OUTPUT",
        "AI assistant answer did not match the expected format",
      );
    }

    let query;
    try {
      query = await submitAssistantQuery(supabase, {
        projectId,
        ideaId: input.ideaId ?? null,
        promptId: projectAssistantPrompt.id,
        promptVersion: projectAssistantPrompt.version,
        modelId: result.modelId,
        requestGroupId: result.requestGroupId,
        corrected: result.corrected,
        question: input.question,
        output: bounded.data,
        rejectedCitations: result.rejectedCitations ?? 0,
        contextIncluded: prepared.included,
        contextTruncated: prepared.truncated,
      });
    } catch (persistError) {
      throw translateIntegrityError(persistError);
    }

    const response: Omit<AssistantAnswerResult, "replay"> = { query };

    await finishIdempotentRequest(supabase, begin.recordId, {
      status: "completed",
      response,
      retentionSeconds: limits.idempotencyTtlSeconds,
    });

    return { ...response, replay: false };
  } catch (error) {
    const errorCode = error instanceof AppError ? error.code : "INTERNAL_ERROR";
    await finishIdempotentRequest(supabase, begin.recordId, {
      status: "failed",
      errorCode,
      retentionSeconds: limits.idempotencyTtlSeconds,
    });
    throw error;
  }
}

export async function listAssistantQueriesForProject(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  query: ListAssistantQueriesQuery,
): Promise<AssistantQueryListResult> {
  await requireProjectPermission(supabase, user, projectId, "content:read");
  return listAssistantQueries(supabase, projectId, query);
}
