import "server-only";
import type { User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { requireProjectPermission } from "@/lib/auth/authorization";
import { AppError, conflict, notFound, validationError } from "@/lib/errors/app-error";
import { translateIntegrityError } from "@/lib/errors/database";
import { getAiLimits } from "@/lib/nexrouter/config";
import { buildUntrustedDataBlock } from "@/lib/nexrouter/prompt-safety";
import {
  problemIdentificationOutputSchema,
  problemIdentificationPrompt,
} from "@/prompts/idea/problem-identification.prompt";
import { findIdeaById } from "@/repositories/idea.repository";
import {
  findIdeaVersion,
  findIdeaVersionByNumber,
} from "@/repositories/idea-version.repository";
import {
  insertProblemIdentificationAnalysis,
  listProblemIdentifications,
} from "@/repositories/idea-analysis.repository";
import { generateStructured } from "@/services/ai.service";
import {
  beginIdempotentRequest,
  finishIdempotentRequest,
  hashRequestPayload,
} from "@/services/ai-idempotency.service";
import type { ListProblemIdentificationsQuery } from "@/schemas/problem-identification.schema";
import type {
  ProblemIdentificationAnalysis,
  ProblemIdentificationListResult,
} from "@/types/problem-identification";
import type { IdeaVersion } from "@/types/idea";

/**
 * Problem Identification service (Phase 4B.2).
 *
 * Flow for one identification request (same guarantees as Phase 4B.1):
 *  1. Authorize: the idea's real project, `content:write` (editor+); archived
 *     ideas are rejected (restore to draft/active first).
 *  2. Pin the exact immutable idea version (current version by default, or an
 *     explicitly provided version that must belong to this idea).
 *  3. Build the prompt input as an untrusted-data block (random nonce
 *     delimiter + delimiter neutralization) and enforce AI_MAX_INPUT_CHARS
 *     before any paid work happens.
 *  4. Claim a required idempotency key (DB-backed) under its own
 *     `problem_identification` scope so a repeated or concurrent request never
 *     triggers a second paid call and never collides with an idea-analysis key.
 *  5. Call the centralized generateStructured AI service (preflight, request
 *     quota, monetary budget, durable attempt ledger, one correction attempt).
 *  6. Validate the parsed output against the bounded output schema.
 *  7. Persist an immutable `idea_analyses` row (analysis_type =
 *     'problem_identification') pinned to the exact idea_version_id, origin
 *     ai_suggestion, validation_status schema_validated, review_status
 *     unreviewed. The database trigger records the lineage chain atomically.
 *  8. Mark the idempotency key completed with the persisted analysis; any
 *     failure marks it failed so a retry can run again.
 *
 * Only the immutable idea version is sent as input, so the analysis is fully
 * reconstructable from its pinned idea_version_id. Mutable project fields are
 * deliberately not used as AI input. The original idea and its versions are
 * never modified, and persistence failure is surfaced as an error — never
 * reported as saved.
 */

export interface IdentifyProblemInput {
  ideaVersionId?: string;
  idempotencyKey: string;
}

export interface IdentifyProblemResult {
  analysis: ProblemIdentificationAnalysis;
  /** True when the response was served from a completed idempotency record. */
  replay: boolean;
}

/** Idempotency scope — distinct from `idea_analysis` (Phase 4B.1). */
const PROBLEM_IDENTIFICATION_SCOPE = "problem_identification";

function buildProblemIdentificationUserContent(version: IdeaVersion): string {
  const payload = JSON.stringify({
    versionNumber: version.versionNumber,
    title: version.title,
    rawIdea: version.rawIdea,
    problemDescription: version.problemDescription,
    targetUsers: version.targetUsers,
  });
  return buildUntrustedDataBlock(payload);
}

export async function identifyProblem(
  supabase: AppSupabaseClient,
  user: User,
  ideaId: string,
  input: IdentifyProblemInput,
): Promise<IdentifyProblemResult> {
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
  const userContent = buildProblemIdentificationUserContent(version);
  const limits = getAiLimits();
  if (problemIdentificationPrompt.system.length + userContent.length > limits.maxInputChars) {
    throw validationError([
      {
        path: "idea",
        message: "Idea content exceeds the configured AI input limit",
      },
    ]);
  }

  // 4. Required idempotency key bound to this user/project/payload.
  const requestHash = hashRequestPayload({
    analysisType: "problem_identification",
    ideaId,
    ideaVersionId: version.id,
    promptId: problemIdentificationPrompt.id,
    promptVersion: problemIdentificationPrompt.version,
  });
  const begin = await beginIdempotentRequest(supabase, {
    userId: user.id,
    projectId: idea.projectId,
    scope: PROBLEM_IDENTIFICATION_SCOPE,
    key: input.idempotencyKey,
    requestHash,
    leaseSeconds: limits.reservationLeaseSeconds,
  });

  if (begin.state === "completed") {
    return { analysis: begin.response as ProblemIdentificationAnalysis, replay: true };
  }
  if (begin.state === "in_progress") {
    throw conflict("An identical problem identification request is already in progress");
  }
  if (begin.state === "conflict") {
    throw conflict("Idempotency key was already used with a different request");
  }

  try {
    // 5. Centralized AI service: preflight → quota/budget → provider → ledger.
    const result = await generateStructured(supabase, {
      task: "problem_identification",
      prompt: problemIdentificationPrompt,
      userContent,
      actor: { userId: user.id, projectId: idea.projectId },
      allowCorrectionRetry: true,
    });

    // 6. Bounded validation of the parsed AI output before persistence.
    const bounded = problemIdentificationOutputSchema.safeParse(result.data);
    if (!bounded.success) {
      throw new AppError(
        "AI_INVALID_OUTPUT",
        "AI problem identification did not match the expected format",
      );
    }

    // 7. Persist an immutable, provenance-pinned problem identification run.
    let analysis: ProblemIdentificationAnalysis;
    try {
      analysis = await insertProblemIdentificationAnalysis(supabase, {
        project_id: idea.projectId,
        idea_id: idea.id,
        idea_version_id: version.id,
        created_by: user.id,
        output: bounded.data,
        prompt_id: problemIdentificationPrompt.id,
        prompt_version: problemIdentificationPrompt.version,
        model_id: result.modelId,
        request_group_id: result.requestGroupId,
        corrected: result.corrected,
      });
    } catch (persistError) {
      // The outer catch marks the idempotency key failed and the error is
      // surfaced — we never claim the analysis was saved.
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

export async function listProblemIdentificationsForIdea(
  supabase: AppSupabaseClient,
  user: User,
  ideaId: string,
  query: ListProblemIdentificationsQuery,
): Promise<ProblemIdentificationListResult> {
  const idea = await findIdeaById(supabase, ideaId);
  if (!idea) throw notFound("Idea");
  await requireProjectPermission(supabase, user, idea.projectId, "content:read");
  return listProblemIdentifications(supabase, ideaId, query);
}
