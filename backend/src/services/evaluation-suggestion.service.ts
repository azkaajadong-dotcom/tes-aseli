import "server-only";
import type { User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { requireProjectPermission } from "@/lib/auth/authorization";
import { AppError, conflict, notFound, validationError } from "@/lib/errors/app-error";
import { translateIntegrityError } from "@/lib/errors/database";
import { getAiLimits } from "@/lib/nexrouter/config";
import { buildUntrustedDataBlock } from "@/lib/nexrouter/prompt-safety";
import {
  evaluationSuggestionOutputSchema,
  evaluationSuggestionPrompt,
} from "@/prompts/evaluations/evaluation-suggestion.prompt";
import { findConceptById } from "@/repositories/concept.repository";
import { findIdeaById } from "@/repositories/idea.repository";
import {
  listEvaluationCriteria,
  listEvaluationsForProject,
  listEvidenceForProject,
} from "@/repositories/evaluation.repository";
import {
  findEvaluationSuggestionRunById,
  listEvaluationSuggestionRuns,
  persistEvaluationSuggestions,
} from "@/repositories/evaluation-suggestion.repository";
import { findEvaluationById } from "@/repositories/evaluation.repository";
import { generateStructured } from "@/services/ai.service";
import {
  beginIdempotentRequest,
  finishIdempotentRequest,
  hashRequestPayload,
} from "@/services/ai-idempotency.service";
import type {
  ListEvaluationSuggestionRunsQuery,
  SuggestEvaluationsBody,
} from "@/schemas/evaluation-suggestion.schema";
import type { Evaluation } from "@/types/evaluation";
import type {
  EvaluationSuggestionRunListResult,
  SuggestEvaluationsResult,
} from "@/types/evaluation-suggestion";

/**
 * Phase R3 — AI evaluation suggestion service.
 *
 * Flow for one suggestion request:
 *  1. Authorize: the concept's real project, `ai:invoke` (editor+).
 *  2. Gather a bounded context: the concept, its idea (if any), the project's
 *     evaluation criteria, and a compact summary of already-recorded
 *     evaluations/evidence with their classifications explicit.
 *  3. Wrap the context + optional instructions as untrusted data and enforce
 *     AI_MAX_INPUT_CHARS before paid work.
 *  4. Claim the required idempotency key (scope `evaluation_suggestion`).
 *  5. Call generateStructured (preflight, quota/budget, attempt ledger, one
 *     correction attempt).
 *  6. Bound-validate the output; persist the immutable run AND the evaluations
 *     atomically (data_classification = 'ai_prediction', source_model = model,
 *     score NULL) via the SECURITY DEFINER RPC.
 *  7. Complete the idempotency record; failures mark it failed for retry.
 *
 * AI predictions are never verified facts: the database check constraint and
 * trigger keep them immutable and out of the verified_fact classification.
 */

const SUGGESTION_SCOPE = "evaluation_suggestion";

export interface SuggestEvaluationsServiceInput extends SuggestEvaluationsBody {
  idempotencyKey: string;
}

export async function suggestConceptEvaluations(
  supabase: AppSupabaseClient,
  user: User,
  conceptId: string,
  input: SuggestEvaluationsServiceInput,
): Promise<SuggestEvaluationsResult> {
  const concept = await findConceptById(supabase, conceptId);
  if (!concept) throw notFound("Concept");
  await requireProjectPermission(supabase, user, concept.projectId, "ai:invoke");

  const [idea, criteriaRes, evaluationsRes, evidenceRes] = await Promise.all([
    concept.ideaId ? findIdeaById(supabase, concept.ideaId) : Promise.resolve(null),
    listEvaluationCriteria(supabase, concept.projectId, {
      page: 1,
      pageSize: 50,
      order: "asc",
    }),
    listEvaluationsForProject(supabase, concept.projectId, {
      page: 1,
      pageSize: 50,
      order: "desc",
      conceptId: concept.id,
    }),
    listEvidenceForProject(supabase, concept.projectId, {
      page: 1,
      pageSize: 50,
      order: "desc",
      conceptId: concept.id,
    }),
  ]);

  const payload = {
    concept: {
      id: concept.id,
      title: concept.title,
      description: concept.description,
      differences: concept.differences,
      benefits: concept.benefits,
      limitations: concept.limitations,
      nextSteps: concept.nextSteps,
      status: concept.status,
      origin: concept.origin,
    },
    idea: idea
      ? {
          id: idea.id,
          title: idea.title,
          rawIdea: idea.rawIdea,
          problemDescription: idea.problemDescription,
          targetUsers: idea.targetUsers,
        }
      : null,
    criteria: criteriaRes.criteria.map((c) => ({
      name: c.name,
      description: c.description,
      evaluationType: c.evaluationType,
    })),
    recordedEvaluations: evaluationsRes.evaluations.map((e) => ({
      evaluationType: e.evaluationType,
      dataClassification: e.dataClassification,
      title: e.title,
      content: e.content,
      score: e.score,
      sourceModel: e.sourceModel,
      validationOutcome: e.validationOutcome,
    })),
    recordedEvidence: evidenceRes.records.map((e) => ({
      evidenceType: e.evidenceType,
      stance: e.stance,
      verificationStatus: e.verificationStatus,
      title: e.title,
      description: e.description,
      provenance: e.provenance,
    })),
    userInstructions: input.instructions ?? null,
  };

  const userContent = buildUntrustedDataBlock(JSON.stringify(payload));
  const limits = getAiLimits();
  if (evaluationSuggestionPrompt.system.length + userContent.length > limits.maxInputChars) {
    throw validationError([
      { path: "instructions", message: "Evaluation suggestion input exceeds the configured AI input limit" },
    ]);
  }

  const inputSnapshot = {
    conceptId: concept.id,
    ideaId: concept.ideaId,
    criteriaCount: criteriaRes.criteria.length,
    recordedEvaluations: evaluationsRes.evaluations.length,
    recordedEvidence: evidenceRes.records.length,
    instructions: input.instructions ?? null,
  };
  // The idempotency hash is bound to the request identity (concept, prompt,
  // instructions) — not to the evolving recorded evaluations/evidence
  // snapshot, which changes after a completed run and would otherwise make a
  // legitimate replay look like a different payload.
  const requestHash = hashRequestPayload({
    task: "evaluation_suggestion",
    conceptId: concept.id,
    promptId: evaluationSuggestionPrompt.id,
    promptVersion: evaluationSuggestionPrompt.version,
    instructions: input.instructions ?? null,
  });
  const begin = await beginIdempotentRequest(supabase, {
    userId: user.id,
    projectId: concept.projectId,
    scope: SUGGESTION_SCOPE,
    key: input.idempotencyKey,
    requestHash,
    leaseSeconds: limits.reservationLeaseSeconds,
  });

  if (begin.state === "completed") {
    return { ...(begin.response as Omit<SuggestEvaluationsResult, "replay">), replay: true };
  }
  if (begin.state === "in_progress") {
    throw conflict("An identical evaluation suggestion request is already in progress");
  }
  if (begin.state === "conflict") {
    throw conflict("Idempotency key was already used with a different request");
  }

  try {
    const result = await generateStructured(supabase, {
      task: "evaluation_suggestion",
      prompt: evaluationSuggestionPrompt,
      userContent,
      actor: { userId: user.id, projectId: concept.projectId },
      allowCorrectionRetry: true,
    });

    const bounded = evaluationSuggestionOutputSchema.safeParse(result.data);
    if (!bounded.success) {
      throw new AppError(
        "AI_INVALID_OUTPUT",
        "AI evaluation suggestions did not match the expected format",
      );
    }

    let persisted: { runId: string; evaluationIds: string[] };
    try {
      persisted = await persistEvaluationSuggestions(supabase, {
        projectId: concept.projectId,
        conceptId: concept.id,
        promptId: evaluationSuggestionPrompt.id,
        promptVersion: evaluationSuggestionPrompt.version,
        modelId: result.modelId,
        requestGroupId: result.requestGroupId,
        corrected: result.corrected,
        inputSnapshot,
        output: bounded.data,
        evaluations: bounded.data.suggestions.map((s) => ({
          evaluationType: s.evaluationType,
          title: s.title,
          content: s.content,
        })),
      });
    } catch (persistError) {
      throw translateIntegrityError(persistError);
    }

    const run = await findEvaluationSuggestionRunById(supabase, persisted.runId);
    if (!run) throw new AppError("INTERNAL_ERROR", "A database error occurred");

    const evaluations: Evaluation[] = [];
    for (const evaluationId of persisted.evaluationIds) {
      const evaluation = await findEvaluationById(supabase, evaluationId);
      if (evaluation) evaluations.push(evaluation);
    }

    const response: Omit<SuggestEvaluationsResult, "replay"> = {
      run,
      evaluations,
      corrected: result.corrected,
    };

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

export async function listEvaluationSuggestionRunsForConcept(
  supabase: AppSupabaseClient,
  user: User,
  conceptId: string,
  query: ListEvaluationSuggestionRunsQuery,
): Promise<EvaluationSuggestionRunListResult> {
  const concept = await findConceptById(supabase, conceptId);
  if (!concept) throw notFound("Concept");
  await requireProjectPermission(supabase, user, concept.projectId, "content:read");
  return listEvaluationSuggestionRuns(supabase, conceptId, query);
}
