import "server-only";
import type { User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { requireProjectPermission } from "@/lib/auth/authorization";
import { AppError, conflict, notFound, validationError } from "@/lib/errors/app-error";
import { logger } from "@/lib/security/logger";
import { translateIntegrityError } from "@/lib/errors/database";
import { getAiLimits } from "@/lib/nexrouter/config";
import { buildUntrustedDataBlock } from "@/lib/nexrouter/prompt-safety";
import {
  elementExtractionOutputSchema,
  elementExtractionPrompt,
} from "@/prompts/references/element-extraction.prompt";
import {
  referenceDiscoveryOutputSchema,
  referenceDiscoveryPrompt,
} from "@/prompts/references/reference-discovery.prompt";
import {
  transformationOpportunityOutputSchema,
  transformationOpportunityPrompt,
} from "@/prompts/references/transformation-opportunity.prompt";
import { findIdeaById } from "@/repositories/idea.repository";
import { findReferenceById } from "@/repositories/reference.repository";
import { findExtractedElementById } from "@/repositories/extracted-element.repository";
import { findIdeaVersionByNumber } from "@/repositories/idea-version.repository";
import {
  findElementTransformationRunById,
  findReferenceDiscoveryRunById,
  findReferenceExtractionById,
  findReferenceSuggestionsByIds,
  listElementTransformationRuns,
  listReferenceDiscoveryRunSummaries,
  listReferenceExtractions,
  listReferenceSuggestions,
  persistElementTransformationRun,
  persistReferenceExtraction,
  persistReferenceSuggestions,
} from "@/repositories/reference-intelligence.repository";
import { generateStructured } from "@/services/ai.service";
import {
  beginIdempotentRequest,
  finishIdempotentRequest,
  hashRequestPayload,
} from "@/services/ai-idempotency.service";
import type {
  DiscoverReferencesBody,
  ExtractElementsBody,
  ListReferenceDiscoveryRunsQuery,
  ListReferenceExtractionsQuery,
  ListReferenceSuggestionsQuery,
  ListTransformationRunsQuery,
  ProposeTransformationBody,
} from "@/schemas/reference-intelligence.schema";
import type {
  DiscoverReferencesResult,
  ElementTransformationRunListResult,
  ExtractElementsResult,
  ProposeTransformationResult,
  ReferenceDiscoveryRunListResult,
  ReferenceExtractionListResult,
  ReferenceSuggestionListResult,
} from "@/types/reference-intelligence";
import type { ExtractedElement } from "@/types/reference";

/**
 * Phase 4C reference intelligence service.
 *
 * Three AI-assisted capabilities, all built on the centralized AI service
 * (preflight, quota/budget, durable attempts, idempotency, one correction):
 *
 * 1. Element extraction from a reference: the model receives ONLY the
 *    reference metadata and the text the user supplied (never fetched from a
 *    URL, never invented). Every extracted element must quote a verbatim
 *    `sourceExcerpt` from that supplied text; ungrounded elements are
 *    removed and counted before persistence. Extracted elements are stored
 *    as origin = 'ai_suggestion' (never auto-approved).
 * 2. Reference discovery: the model has no browsing capability and proposes
 *    research leads only (kind of source, search keywords, what to look for,
 *    verification steps). No URLs/authors/publications are accepted from the
 *    model; leads are stored in reference_suggestions (never references)
 *    until a human creates a real reference with actual source information.
 * 3. Transformation opportunities for one extracted element: the model
 *    proposes adaptations while keeping the original source characteristic,
 *    the extracted element, the proposed transformation and any resulting
 *    concept direction distinct. Nothing is created as a concept or approved.
 */

const EXTRACTION_SCOPE = "reference_extraction";
const DISCOVERY_SCOPE = "reference_discovery";
const TRANSFORMATION_SCOPE = "element_transformation";

const MIN_EXCERPT_CHARS = 12;

/** Collapse whitespace and lowercase for verbatim quote comparison. */
export function normalizeForQuoteMatch(value: string): string {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

/**
 * True when `excerpt` appears verbatim in `sourceText` after whitespace and
 * case normalization. Surrounding quotation marks in the model output are
 * ignored. Very short excerpts are rejected to avoid trivial matches.
 */
export function isExcerptGrounded(excerpt: string, sourceText: string): boolean {
  const stripped = excerpt
    .trim()
    .replace(/^["'“”‘’]+/, "")
    .replace(/["'“”‘’]+$/, "")
    .trim();
  const normalizedExcerpt = normalizeForQuoteMatch(stripped);
  if (normalizedExcerpt.length < MIN_EXCERPT_CHARS) return false;
  return normalizeForQuoteMatch(sourceText).includes(normalizedExcerpt);
}

async function requireIdeaInProject(
  supabase: AppSupabaseClient,
  projectId: string,
  ideaId: string,
): Promise<{ id: string; title: string; rawIdea: string; problemDescription: string | null; targetUsers: string | null; currentVersion: number; status: string }> {
  const idea = await findIdeaById(supabase, ideaId);
  if (!idea || idea.projectId !== projectId) throw notFound("Idea");
  return idea;
}

async function loadIdeaContext(
  supabase: AppSupabaseClient,
  ideaId: string,
): Promise<Record<string, unknown> | null> {
  const idea = await findIdeaById(supabase, ideaId);
  if (!idea) return null;
  const version = await findIdeaVersionByNumber(supabase, idea.id, idea.currentVersion);
  return {
    title: version?.title ?? idea.title,
    rawIdea: version?.rawIdea ?? idea.rawIdea,
    problemDescription: version?.problemDescription ?? idea.problemDescription,
    targetUsers: version?.targetUsers ?? idea.targetUsers,
  };
}

// ---------------------------------------------------------------------------
// 1. Element extraction
// ---------------------------------------------------------------------------

export interface ExtractElementsServiceInput extends ExtractElementsBody {
  idempotencyKey: string;
}

export async function extractReferenceElements(
  supabase: AppSupabaseClient,
  user: User,
  referenceId: string,
  input: ExtractElementsServiceInput,
): Promise<ExtractElementsResult> {
  const reference = await findReferenceById(supabase, referenceId);
  if (!reference) throw notFound("Reference");
  await requireProjectPermission(supabase, user, reference.projectId, "content:write");

  if (input.ideaId) {
    await requireIdeaInProject(supabase, reference.projectId, input.ideaId);
  }

  // Source text: user-supplied text, else the stored reference summary. Never
  // fetched from the reference URL and never invented.
  let inputSource: "user_text" | "reference_summary";
  let sourceText: string;
  if (input.referenceText) {
    inputSource = "user_text";
    sourceText = input.referenceText;
  } else if (reference.summary && reference.summary.trim().length >= 20) {
    inputSource = "reference_summary";
    sourceText = reference.summary;
  } else {
    throw validationError([
      {
        path: "referenceText",
        message:
          "Provide referenceText (at least 20 characters) or store a summary of at least 20 characters on the reference",
      },
    ]);
  }

  const ideaContext = input.ideaId ? await loadIdeaContext(supabase, input.ideaId) : null;
  const payload = {
    idea: ideaContext,
    reference: {
      title: reference.title,
      sourceType: reference.sourceType,
      author: reference.author,
      publication: reference.publication,
      sourceUrl: reference.sourceUrl,
      summary: reference.summary,
    },
    referenceText: sourceText,
  };
  const userContent = buildUntrustedDataBlock(JSON.stringify(payload));
  const limits = getAiLimits();
  if (elementExtractionPrompt.system.length + userContent.length > limits.maxInputChars) {
    throw validationError([
      { path: "referenceText", message: "Reference text exceeds the configured AI input limit" },
    ]);
  }

  const inputSnapshot = {
    inputSource,
    textChars: sourceText.length,
    ideaId: input.ideaId ?? null,
  };
  const requestHash = hashRequestPayload({
    task: "reference_extraction",
    referenceId,
    ideaId: input.ideaId ?? null,
    inputSource,
    sourceText,
    promptId: elementExtractionPrompt.id,
    promptVersion: elementExtractionPrompt.version,
  });
  const begin = await beginIdempotentRequest(supabase, {
    userId: user.id,
    projectId: reference.projectId,
    scope: EXTRACTION_SCOPE,
    key: input.idempotencyKey,
    requestHash,
    leaseSeconds: limits.reservationLeaseSeconds,
  });

  if (begin.state === "completed") {
    return { ...(begin.response as Omit<ExtractElementsResult, "replay">), replay: true };
  }
  if (begin.state === "in_progress") {
    throw conflict("An identical element extraction request is already in progress");
  }
  if (begin.state === "conflict") {
    throw conflict("Idempotency key was already used with a different request");
  }

  try {
    const result = await generateStructured(supabase, {
      task: "reference_extraction",
      prompt: elementExtractionPrompt,
      userContent,
      actor: { userId: user.id, projectId: reference.projectId },
      allowCorrectionRetry: true,
    });

    const bounded = elementExtractionOutputSchema.safeParse(result.data);
    if (!bounded.success) {
      throw new AppError(
        "AI_INVALID_OUTPUT",
        "AI element extraction did not match the expected format",
      );
    }

    // Grounding: keep only elements whose sourceExcerpt is verbatim in the
    // supplied source text. Ungrounded elements are never fabricated into
    // stored data; they are removed and counted.
    const grounded = bounded.data.elements.filter((e) =>
      isExcerptGrounded(e.sourceExcerpt, sourceText),
    );
    const rejectedCount = bounded.data.elements.length - grounded.length;

    const storedOutput = { elements: grounded };

    let persisted: { runId: string; elementIds: string[] };
    try {
      persisted = await persistReferenceExtraction(supabase, {
        projectId: reference.projectId,
        referenceId: reference.id,
        promptId: elementExtractionPrompt.id,
        promptVersion: elementExtractionPrompt.version,
        modelId: result.modelId,
        requestGroupId: result.requestGroupId,
        corrected: result.corrected,
        inputSource,
        inputSnapshot,
        output: storedOutput,
        elements: grounded.map((e) => ({
          label: e.label,
          elementType: e.elementType,
          content: e.content,
          rationale: e.rationale,
          sourceExcerpt: e.sourceExcerpt,
        })),
        rejectedCount,
      });
    } catch (persistError) {
      throw translateIntegrityError(persistError);
    }

    const extraction = await findReferenceExtractionById(
      supabase,
      reference.id,
      persisted.runId,
    );
    if (!extraction) {
      throw new AppError("INTERNAL_ERROR", "A database error occurred");
    }

    const elements: ExtractedElement[] = [];
    for (const elementId of persisted.elementIds) {
      const element = await findExtractedElementById(supabase, elementId);
      if (element) elements.push(element);
    }

    const response: Omit<ExtractElementsResult, "replay"> = {
      extraction,
      elements,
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

export async function listReferenceExtractionsForReference(
  supabase: AppSupabaseClient,
  user: User,
  referenceId: string,
  query: ListReferenceExtractionsQuery,
): Promise<ReferenceExtractionListResult> {
  const reference = await findReferenceById(supabase, referenceId);
  if (!reference) throw notFound("Reference");
  await requireProjectPermission(supabase, user, reference.projectId, "content:read");
  return listReferenceExtractions(supabase, referenceId, query);
}

// ---------------------------------------------------------------------------
// 2. Reference discovery (research leads only)
// ---------------------------------------------------------------------------

export interface DiscoverReferencesServiceInput extends DiscoverReferencesBody {
  idempotencyKey: string;
}

export async function discoverReferences(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  input: DiscoverReferencesServiceInput,
): Promise<DiscoverReferencesResult> {
  await requireProjectPermission(supabase, user, projectId, "content:write");

  let idea: { id: string; title: string; rawIdea: string; problemDescription: string | null; targetUsers: string | null; currentVersion: number; status: string } | null = null;
  if (input.ideaId) {
    idea = await requireIdeaInProject(supabase, projectId, input.ideaId);
  }

  const payload = {
    idea: idea
      ? {
          title: idea.title,
          rawIdea: idea.rawIdea,
          problemDescription: idea.problemDescription,
          targetUsers: idea.targetUsers,
        }
      : null,
    searchKeywords: input.searchKeywords ?? [],
    industry: input.industry ?? null,
    desiredReferenceType: input.desiredReferenceType ?? null,
    instructions: input.instructions ?? null,
    requestedCount: input.count,
  };
  const userContent = buildUntrustedDataBlock(JSON.stringify(payload));
  const limits = getAiLimits();
  if (referenceDiscoveryPrompt.system.length + userContent.length > limits.maxInputChars) {
    throw validationError([
      { path: "searchKeywords", message: "Reference discovery input exceeds the configured AI input limit" },
    ]);
  }

  const inputSnapshot = {
    ideaId: input.ideaId ?? null,
    searchKeywords: input.searchKeywords ?? [],
    industry: input.industry ?? null,
    desiredReferenceType: input.desiredReferenceType ?? null,
    instructions: input.instructions ?? null,
    count: input.count,
  };
  const requestHash = hashRequestPayload({
    task: "reference_discovery",
    projectId,
    promptId: referenceDiscoveryPrompt.id,
    promptVersion: referenceDiscoveryPrompt.version,
    payload,
  });
  const begin = await beginIdempotentRequest(supabase, {
    userId: user.id,
    projectId,
    scope: DISCOVERY_SCOPE,
    key: input.idempotencyKey,
    requestHash,
    leaseSeconds: limits.reservationLeaseSeconds,
  });

  if (begin.state === "completed") {
    return { ...(begin.response as Omit<DiscoverReferencesResult, "replay">), replay: true };
  }
  if (begin.state === "in_progress") {
    throw conflict("An identical reference discovery request is already in progress");
  }
  if (begin.state === "conflict") {
    throw conflict("Idempotency key was already used with a different request");
  }

  try {
    const result = await generateStructured(supabase, {
      task: "reference_discovery",
      prompt: referenceDiscoveryPrompt,
      userContent,
      actor: { userId: user.id, projectId },
      allowCorrectionRetry: true,
    });

    const bounded = referenceDiscoveryOutputSchema.safeParse(result.data);
    if (!bounded.success) {
      logger.warn("AI reference discovery failed bounded validation", {
        issues: bounded.error.issues.slice(0, 20).map((issue) => ({
          path: issue.path.join("."),
          code: issue.code,
          message: issue.message,
        })),
      });
      throw new AppError(
        "AI_INVALID_OUTPUT",
        "AI reference discovery did not match the expected format",
      );
    }

    // The model may return more leads than requested; persist and return at
    // most `count` so the response count always matches the visible results
    // (and the stored `output` mirrors exactly what was persisted).
    const requested = input.count;
    const suggestionsToPersist =
      requested !== undefined && bounded.data.suggestions.length > requested
        ? bounded.data.suggestions.slice(0, requested)
        : bounded.data.suggestions;
    const outputToPersist =
      suggestionsToPersist.length === bounded.data.suggestions.length
        ? bounded.data
        : { ...bounded.data, suggestions: suggestionsToPersist };

    let persisted: { runId: string; suggestionIds: string[] };
    try {
      persisted = await persistReferenceSuggestions(supabase, {
        projectId,
        ideaId: input.ideaId ?? null,
        promptId: referenceDiscoveryPrompt.id,
        promptVersion: referenceDiscoveryPrompt.version,
        modelId: result.modelId,
        requestGroupId: result.requestGroupId,
        corrected: result.corrected,
        inputSnapshot,
        output: outputToPersist,
        suggestions: suggestionsToPersist,
      });
    } catch (persistError) {
      throw translateIntegrityError(persistError);
    }

    // `persist_reference_suggestions` returns the run id and suggestion ids;
    // fetch the persisted rows (ordered by the returned ids) and confirm the
    // immutable run row exists.
    const suggestions = await findReferenceSuggestionsByIds(supabase, persisted.suggestionIds);
    const run = await findReferenceDiscoveryRunById(supabase, persisted.runId);
    if (!run) {
      throw new AppError("INTERNAL_ERROR", "A database error occurred");
    }

    const response: Omit<DiscoverReferencesResult, "replay"> = {
      runId: persisted.runId,
      searchKeywords: run.output.searchKeywords,
      suggestions,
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

export async function listReferenceSuggestionsForProject(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  query: ListReferenceSuggestionsQuery,
): Promise<ReferenceSuggestionListResult> {
  await requireProjectPermission(supabase, user, projectId, "content:read");
  return listReferenceSuggestions(supabase, projectId, query);
}

/**
 * List stored discovery runs for a project (newest first) with their per-run
 * suggestion counts, so the UI can scope its results to the latest run while
 * the full immutable history stays available.
 */
export async function listReferenceDiscoveryRunsForProject(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  query: ListReferenceDiscoveryRunsQuery,
): Promise<ReferenceDiscoveryRunListResult> {
  await requireProjectPermission(supabase, user, projectId, "content:read");
  const cursor =
    query.before && query.beforeId
      ? { createdAt: query.before, id: query.beforeId }
      : undefined;
  return listReferenceDiscoveryRunSummaries(supabase, projectId, {
    limit: query.limit,
    order: query.order,
    cursor,
  });
}

// ---------------------------------------------------------------------------
// 3. Transformation opportunities for an extracted element
// ---------------------------------------------------------------------------

export interface ProposeTransformationServiceInput extends ProposeTransformationBody {
  idempotencyKey: string;
}

export async function proposeElementTransformation(
  supabase: AppSupabaseClient,
  user: User,
  elementId: string,
  input: ProposeTransformationServiceInput,
): Promise<ProposeTransformationResult> {
  const element = await findExtractedElementById(supabase, elementId);
  if (!element) throw notFound("Extracted element");
  await requireProjectPermission(supabase, user, element.projectId, "content:write");

  if (input.ideaId) {
    await requireIdeaInProject(supabase, element.projectId, input.ideaId);
  }

  const reference = await findReferenceById(supabase, element.referenceId);
  const ideaContext = input.ideaId ? await loadIdeaContext(supabase, input.ideaId) : null;

  const payload = {
    idea: ideaContext,
    reference: reference
      ? {
          title: reference.title,
          sourceType: reference.sourceType,
          author: reference.author,
          publication: reference.publication,
        }
      : null,
    extractedElement: {
      label: element.label,
      elementType: element.elementType,
      content: element.content,
      rationale: element.rationale,
      sourceExcerpt: element.sourceExcerpt,
      origin: element.origin,
    },
    instructions: input.instructions ?? null,
  };
  const userContent = buildUntrustedDataBlock(JSON.stringify(payload));
  const limits = getAiLimits();
  if (transformationOpportunityPrompt.system.length + userContent.length > limits.maxInputChars) {
    throw validationError([
      { path: "instructions", message: "Transformation input exceeds the configured AI input limit" },
    ]);
  }

  const inputSnapshot = {
    elementId: element.id,
    referenceId: element.referenceId,
    ideaId: input.ideaId ?? null,
    instructions: input.instructions ?? null,
  };
  const requestHash = hashRequestPayload({
    task: "element_transformation",
    elementId: element.id,
    promptId: transformationOpportunityPrompt.id,
    promptVersion: transformationOpportunityPrompt.version,
    payload,
  });
  const begin = await beginIdempotentRequest(supabase, {
    userId: user.id,
    projectId: element.projectId,
    scope: TRANSFORMATION_SCOPE,
    key: input.idempotencyKey,
    requestHash,
    leaseSeconds: limits.reservationLeaseSeconds,
  });

  if (begin.state === "completed") {
    return { ...(begin.response as Omit<ProposeTransformationResult, "replay">), replay: true };
  }
  if (begin.state === "in_progress") {
    throw conflict("An identical transformation request is already in progress");
  }
  if (begin.state === "conflict") {
    throw conflict("Idempotency key was already used with a different request");
  }

  try {
    const result = await generateStructured(supabase, {
      task: "element_transformation",
      prompt: transformationOpportunityPrompt,
      userContent,
      actor: { userId: user.id, projectId: element.projectId },
      allowCorrectionRetry: true,
    });

    const bounded = transformationOpportunityOutputSchema.safeParse(result.data);
    if (!bounded.success) {
      throw new AppError(
        "AI_INVALID_OUTPUT",
        "AI transformation proposal did not match the expected format",
      );
    }

    let persisted: { runId: string };
    try {
      persisted = await persistElementTransformationRun(supabase, {
        projectId: element.projectId,
        elementId: element.id,
        promptId: transformationOpportunityPrompt.id,
        promptVersion: transformationOpportunityPrompt.version,
        modelId: result.modelId,
        requestGroupId: result.requestGroupId,
        corrected: result.corrected,
        inputSnapshot,
        output: bounded.data,
      });
    } catch (persistError) {
      throw translateIntegrityError(persistError);
    }

    const transformation = await findElementTransformationRunById(
      supabase,
      element.id,
      persisted.runId,
    );
    if (!transformation) {
      throw new AppError("INTERNAL_ERROR", "A database error occurred");
    }

    const response: Omit<ProposeTransformationResult, "replay"> = {
      transformation,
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

export async function listElementTransformationRunsForElement(
  supabase: AppSupabaseClient,
  user: User,
  elementId: string,
  query: ListTransformationRunsQuery,
): Promise<ElementTransformationRunListResult> {
  const element = await findExtractedElementById(supabase, elementId);
  if (!element) throw notFound("Extracted element");
  await requireProjectPermission(supabase, user, element.projectId, "content:read");
  return listElementTransformationRuns(supabase, elementId, query);
}
