import "server-only";
import type { User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { requireProjectPermission } from "@/lib/auth/authorization";
import { AppError, conflict, notFound, validationError } from "@/lib/errors/app-error";
import { translateIntegrityError } from "@/lib/errors/database";
import { getAiLimits } from "@/lib/nexrouter/config";
import { buildUntrustedDataBlock } from "@/lib/nexrouter/prompt-safety";
import {
  conceptGenerationOutputSchema,
  conceptGenerationPrompt,
} from "@/prompts/concepts/concept-generation.prompt";
import { findIdeaById } from "@/repositories/idea.repository";
import {
  findIdeaVersion,
  findIdeaVersionByNumber,
} from "@/repositories/idea-version.repository";
import {
  findIdeaDnaById,
  findProblemIdentificationById,
} from "@/repositories/idea-analysis.repository";
import { findExtractedElementById } from "@/repositories/extracted-element.repository";
import { persistConceptGeneration } from "@/repositories/concept-generation.repository";
import { generateStructured } from "@/services/ai.service";
import {
  beginIdempotentRequest,
  finishIdempotentRequest,
  hashRequestPayload,
} from "@/services/ai-idempotency.service";
import type { GenerateConceptsBody } from "@/schemas/concept-generation.schema";
import type { Concept, ConceptGenerationResult } from "@/types/concept";
import type { IdeaVersion } from "@/types/idea";

/**
 * AI concept generation service (Phase 4D).
 *
 * Flow for one generation request:
 *  1. Authorize: the idea's real project, `content:write` (editor+); archived
 *     ideas are rejected.
 *  2. Pin the exact immutable idea version; optionally load a non-rejected
 *     problem-identification analysis and Idea DNA analysis of the same idea,
 *     and selected extracted elements of the same project (AI-extracted
 *     elements only after human approval; all validated server-side).
 *  3. Assemble the input as an untrusted-data block and enforce
 *     AI_MAX_INPUT_CHARS before paid work.
 *  4. Claim the required idempotency key (scope `concept_generation`).
 *  5. Call the centralized generateStructured AI service (preflight, quota,
 *     budget, durable attempt ledger, one correction attempt).
 *  6. Validate the parsed output against the bounded output schema.
 *  7. Atomically persist the generation run + concepts (origin ai_suggestion,
 *     status draft, never auto-approved) and their lineage nodes/edges via the
 *     SECURITY DEFINER RPC.
 *  8. Complete the idempotency record; failures mark it failed for retry.
 */

export interface GenerateConceptsInput extends GenerateConceptsBody {
  idempotencyKey: string;
}

const GENERATION_SCOPE = "concept_generation";

function buildGenerationUserContent(input: {
  version: IdeaVersion;
  problem: { output: unknown } | null;
  dna: { output: unknown } | null;
  elements: Array<{
    id: string;
    label: string;
    elementType: string;
    content: string;
    referenceId: string;
    rationale: string | null;
  }>;
  instructions: string | undefined;
  count: number;
}): string {
  const payload = JSON.stringify({
    ideaVersion: {
      versionNumber: input.version.versionNumber,
      title: input.version.title,
      rawIdea: input.version.rawIdea,
      problemDescription: input.version.problemDescription,
      targetUsers: input.version.targetUsers,
    },
    problemIdentification: input.problem ? input.problem.output : null,
    ideaDna: input.dna ? input.dna.output : null,
    extractedElements: input.elements,
    userInstructions: input.instructions ?? null,
    requestedConceptCount: input.count,
  });
  return buildUntrustedDataBlock(payload);
}

export async function generateConcepts(
  supabase: AppSupabaseClient,
  user: User,
  ideaId: string,
  input: GenerateConceptsInput,
): Promise<ConceptGenerationResult> {
  // 1. Resolve the idea and authorize against its real project.
  const idea = await findIdeaById(supabase, ideaId);
  if (!idea) throw notFound("Idea");
  await requireProjectPermission(supabase, user, idea.projectId, "content:write");

  if (idea.status === "archived") {
    throw conflict(
      "Archived ideas cannot be used for concept generation; set the idea status back to draft or active first",
    );
  }

  // 2. Pin the exact immutable version.
  const version = input.ideaVersionId
    ? await findIdeaVersion(supabase, ideaId, input.ideaVersionId)
    : await findIdeaVersionByNumber(supabase, ideaId, idea.currentVersion);
  if (!version) throw notFound("Idea version");

  // Optional problem identification: must be a problem-identification run of
  // this idea. A rejected or revision-requested analysis is not valid input
  // (the reviewer explicitly asked not to rely on it).
  let problem: { id: string; output: unknown } | null = null;
  if (input.problemAnalysisId) {
    const problemRun = await findProblemIdentificationById(supabase, ideaId, input.problemAnalysisId);
    if (!problemRun) throw notFound("Problem identification analysis");
    if (problemRun.reviewStatus === "rejected" || problemRun.reviewStatus === "revised") {
      throw validationError([
        {
          path: "problemAnalysisId",
          message: `This problem identification analysis was ${problemRun.reviewStatus === "rejected" ? "rejected" : "marked for revision"} and cannot be used as generation input`,
        },
      ]);
    }
    problem = { id: problemRun.id, output: problemRun.output };
  }

  // Optional DNA analysis: must be a DNA run of this idea. Rejected or
  // revision-requested runs are not valid input.
  let dna: { id: string; output: unknown } | null = null;
  if (input.dnaAnalysisId) {
    const dnaRun = await findIdeaDnaById(supabase, ideaId, input.dnaAnalysisId);
    if (!dnaRun) throw notFound("Idea DNA analysis");
    if (dnaRun.reviewStatus === "rejected" || dnaRun.reviewStatus === "revised") {
      throw validationError([
        {
          path: "dnaAnalysisId",
          message: `This Idea DNA analysis was ${dnaRun.reviewStatus === "rejected" ? "rejected" : "marked for revision"} and cannot be used as generation input`,
        },
      ]);
    }
    dna = { id: dnaRun.id, output: dnaRun.output };
  }

  // Optional extracted elements: each must be in this project (RLS-scoped).
  // AI-extracted elements are accepted only after explicit human approval
  // (origin = 'ai_suggestion' requires approvedBy); human-created elements
  // are already human-authored and need no approval.
  const elements: Array<{
    id: string;
    label: string;
    elementType: string;
    content: string;
    referenceId: string;
    rationale: string | null;
  }> = [];
  for (const elementId of input.elementIds ?? []) {
    const element = await findExtractedElementById(supabase, elementId);
    if (!element || element.projectId !== idea.projectId) {
      throw notFound("Extracted element");
    }
    if (element.origin === "ai_suggestion" && !element.approvedBy) {
      throw validationError([
        {
          path: "elementIds",
          message: "AI-extracted elements must be approved by a human before they can be used for concept generation",
        },
      ]);
    }
    elements.push({
      id: element.id,
      label: element.label,
      elementType: element.elementType,
      content: element.content,
      referenceId: element.referenceId,
      rationale: element.rationale,
    });
  }

  // 3. Untrusted input + configured input limit (before any paid work).
  const userContent = buildGenerationUserContent({
    version,
    problem,
    dna,
    elements,
    instructions: input.instructions,
    count: input.count,
  });
  const limits = getAiLimits();
  if (conceptGenerationPrompt.system.length + userContent.length > limits.maxInputChars) {
    throw validationError([
      { path: "idea", message: "Concept generation input exceeds the configured AI input limit" },
    ]);
  }

  // 4. Required idempotency key bound to this user/project/payload.
  const inputSources = {
    ideaVersionId: version.id,
    problemAnalysisId: problem?.id ?? null,
    dnaAnalysisId: dna?.id ?? null,
    elementIds: elements.map((e) => e.id),
    instructions: input.instructions ?? null,
    count: input.count,
  };
  const requestHash = hashRequestPayload({
    task: "concept_generation",
    ideaId,
    promptId: conceptGenerationPrompt.id,
    promptVersion: conceptGenerationPrompt.version,
    inputSources,
    instructions: input.instructions ?? null,
  });
  const begin = await beginIdempotentRequest(supabase, {
    userId: user.id,
    projectId: idea.projectId,
    scope: GENERATION_SCOPE,
    key: input.idempotencyKey,
    requestHash,
    leaseSeconds: limits.reservationLeaseSeconds,
  });

  if (begin.state === "completed") {
    return { ...(begin.response as Omit<ConceptGenerationResult, "replay">), replay: true };
  }
  if (begin.state === "in_progress") {
    throw conflict("An identical concept generation request is already in progress");
  }
  if (begin.state === "conflict") {
    throw conflict("Idempotency key was already used with a different request");
  }

  try {
    // 5. Centralized AI service: preflight → quota/budget → provider → ledger.
    const result = await generateStructured(supabase, {
      task: "concept_generation",
      prompt: conceptGenerationPrompt,
      userContent,
      actor: { userId: user.id, projectId: idea.projectId },
      allowCorrectionRetry: true,
    });

    // 6. Bounded validation before persistence.
    const bounded = conceptGenerationOutputSchema.safeParse(result.data);
    if (!bounded.success) {
      throw new AppError(
        "AI_INVALID_OUTPUT",
        "AI concept generation did not match the expected format",
      );
    }

    // 7. Atomically persist the run + concepts (never auto-approved).
    let persisted: { runId: string; concepts: Concept[] };
    try {
      persisted = await persistConceptGeneration(supabase, {
        projectId: idea.projectId,
        ideaId: idea.id,
        ideaVersionId: version.id,
        promptId: conceptGenerationPrompt.id,
        promptVersion: conceptGenerationPrompt.version,
        modelId: result.modelId,
        requestGroupId: result.requestGroupId,
        corrected: result.corrected,
        inputSources,
        output: bounded.data,
        concepts: bounded.data.concepts.map((c) => ({
          title: c.title,
          description: c.description,
          differences: c.differences,
          benefits: c.benefits,
          limitations: c.limitations,
          nextSteps: c.nextSteps,
        })),
      });
    } catch (persistError) {
      throw translateIntegrityError(persistError);
    }

    const response: Omit<ConceptGenerationResult, "replay"> = {
      runId: persisted.runId,
      concepts: persisted.concepts,
      corrected: result.corrected,
    };

    // 8. Complete the idempotency record.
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
