import "server-only";
import type { User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { requireProjectPermission } from "@/lib/auth/authorization";
import { AppError, conflict, notFound, validationError } from "@/lib/errors/app-error";
import { translateIntegrityError } from "@/lib/errors/database";
import { getAiLimits } from "@/lib/nexrouter/config";
import { buildUntrustedDataBlock } from "@/lib/nexrouter/prompt-safety";
import {
  ideaDnaOutputSchema,
  ideaDnaPrompt,
} from "@/prompts/idea/idea-dna.prompt";
import { findIdeaById } from "@/repositories/idea.repository";
import {
  findIdeaVersion,
  findIdeaVersionByNumber,
} from "@/repositories/idea-version.repository";
import {
  insertIdeaDnaAnalysis,
  listIdeaDnaAnalyses,
} from "@/repositories/idea-analysis.repository";
import { generateStructured } from "@/services/ai.service";
import {
  beginIdempotentRequest,
  finishIdempotentRequest,
  hashRequestPayload,
} from "@/services/ai-idempotency.service";
import type { ListIdeaDnaQuery } from "@/schemas/idea-dna.schema";
import type { IdeaDnaAnalysis, IdeaDnaListResult } from "@/types/idea-dna";
import type { IdeaVersion } from "@/types/idea";

/**
 * Idea DNA service (Phase 4B.3).
 *
 * Flow for one DNA extraction (same guarantees as Phase 4B.1/4B.2):
 *  1. Authorize: the idea's real project, `content:write` (editor+); archived
 *     ideas are rejected (restore to draft/active first).
 *  2. Pin the exact immutable idea version (current version by default, or an
 *     explicitly provided version that must belong to this idea).
 *  3. Build the prompt input as an untrusted-data block (random nonce
 *     delimiter + delimiter neutralization) and enforce AI_MAX_INPUT_CHARS
 *     before any paid work happens.
 *  4. Claim a required idempotency key (DB-backed) under its own `idea_dna`
 *     scope so a repeated or concurrent request never triggers a second paid
 *     call and never collides with other analysis scopes.
 *  5. Call the centralized generateStructured AI service (preflight, request
 *     quota, monetary budget, durable attempt ledger, one correction attempt).
 *  6. Validate the parsed output against the bounded output schema.
 *  7. Persist an immutable `idea_analyses` row (analysis_type = 'idea_dna')
 *     pinned to the exact idea_version_id, origin ai_suggestion,
 *     validation_status schema_validated, review_status unreviewed. The
 *     database trigger records the lineage chain atomically.
 *  8. Mark the idempotency key completed with the persisted analysis; any
 *     failure marks it failed so a retry can run again.
 *
 * Only the immutable idea version is sent as input, so the analysis is fully
 * reconstructable from its pinned idea_version_id. The original idea and its
 * versions are never modified, and persistence failure is surfaced as an
 * error — never reported as saved.
 */

export interface ExtractIdeaDnaInput {
  ideaVersionId?: string;
  idempotencyKey: string;
}

export interface ExtractIdeaDnaResult {
  analysis: IdeaDnaAnalysis;
  /** True when the response was served from a completed idempotency record. */
  replay: boolean;
}

/** Idempotency scope — distinct from other analysis types. */
const IDEA_DNA_SCOPE = "idea_dna";

function buildIdeaDnaUserContent(version: IdeaVersion): string {
  const payload = JSON.stringify({
    versionNumber: version.versionNumber,
    title: version.title,
    rawIdea: version.rawIdea,
    problemDescription: version.problemDescription,
    targetUsers: version.targetUsers,
  });
  return buildUntrustedDataBlock(payload);
}

export async function extractIdeaDna(
  supabase: AppSupabaseClient,
  user: User,
  ideaId: string,
  input: ExtractIdeaDnaInput,
): Promise<ExtractIdeaDnaResult> {
  // 1. Resolve the idea and authorize against its real project.
  const idea = await findIdeaById(supabase, ideaId);
  if (!idea) throw notFound("Idea");
  await requireProjectPermission(supabase, user, idea.projectId, "content:write");

  if (idea.status === "archived") {
    throw conflict(
      "Archived ideas cannot be analysed; set the idea status back to draft or active first",
    );
  }

  // 2. Pin the exact immutable version to analyse.
  const version = input.ideaVersionId
    ? await findIdeaVersion(supabase, ideaId, input.ideaVersionId)
    : await findIdeaVersionByNumber(supabase, ideaId, idea.currentVersion);
  if (!version) throw notFound("Idea version");

  // 3. Untrusted input + configured input limit (checked before any paid work).
  const userContent = buildIdeaDnaUserContent(version);
  const limits = getAiLimits();
  if (ideaDnaPrompt.system.length + userContent.length > limits.maxInputChars) {
    throw validationError([
      {
        path: "idea",
        message: "Idea content exceeds the configured AI input limit",
      },
    ]);
  }

  // 4. Required idempotency key bound to this user/project/payload.
  const requestHash = hashRequestPayload({
    analysisType: "idea_dna",
    ideaId,
    ideaVersionId: version.id,
    promptId: ideaDnaPrompt.id,
    promptVersion: ideaDnaPrompt.version,
  });
  const begin = await beginIdempotentRequest(supabase, {
    userId: user.id,
    projectId: idea.projectId,
    scope: IDEA_DNA_SCOPE,
    key: input.idempotencyKey,
    requestHash,
    leaseSeconds: limits.reservationLeaseSeconds,
  });

  if (begin.state === "completed") {
    return { analysis: begin.response as IdeaDnaAnalysis, replay: true };
  }
  if (begin.state === "in_progress") {
    throw conflict("An identical idea DNA request is already in progress");
  }
  if (begin.state === "conflict") {
    throw conflict("Idempotency key was already used with a different request");
  }

  try {
    // 5. Centralized AI service: preflight → quota/budget → provider → ledger.
    const result = await generateStructured(supabase, {
      task: "idea_dna",
      prompt: ideaDnaPrompt,
      userContent,
      actor: { userId: user.id, projectId: idea.projectId },
      allowCorrectionRetry: true,
    });

    // 6. Bounded validation of the parsed AI output before persistence.
    const bounded = ideaDnaOutputSchema.safeParse(result.data);
    if (!bounded.success) {
      throw new AppError(
        "AI_INVALID_OUTPUT",
        "AI idea DNA did not match the expected format",
      );
    }

    // 7. Persist an immutable, provenance-pinned idea DNA run.
    let analysis: IdeaDnaAnalysis;
    try {
      analysis = await insertIdeaDnaAnalysis(supabase, {
        project_id: idea.projectId,
        idea_id: idea.id,
        idea_version_id: version.id,
        created_by: user.id,
        output: bounded.data,
        prompt_id: ideaDnaPrompt.id,
        prompt_version: ideaDnaPrompt.version,
        model_id: result.modelId,
        request_group_id: result.requestGroupId,
        corrected: result.corrected,
      });
    } catch (persistError) {
      throw translateIntegrityError(persistError);
    }

    // 8. Complete the idempotency record with the persisted analysis.
    await finishIdempotentRequest(supabase, begin.recordId, {
      status: "completed",
      response: analysis,
      retentionSeconds: limits.idempotencyTtlSeconds,
    });

    return { analysis, replay: false };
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

export async function listIdeaDnaForIdea(
  supabase: AppSupabaseClient,
  user: User,
  ideaId: string,
  query: ListIdeaDnaQuery,
): Promise<IdeaDnaListResult> {
  const idea = await findIdeaById(supabase, ideaId);
  if (!idea) throw notFound("Idea");
  await requireProjectPermission(supabase, user, idea.projectId, "content:read");
  return listIdeaDnaAnalyses(supabase, ideaId, query);
}
