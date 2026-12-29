import "server-only";
import { createHash } from "node:crypto";
import type { User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { requireProjectPermission } from "@/lib/auth/authorization";
import { AppError, conflict, notFound, validationError } from "@/lib/errors/app-error";
import { translateIntegrityError } from "@/lib/errors/database";
import { getAiLimits } from "@/lib/nexrouter/config";
import { buildUntrustedDataBlock } from "@/lib/nexrouter/prompt-safety";
import {
  blueprintNarrativeOutputSchema,
  blueprintNarrativePrompt,
  type BlueprintNarrativeOutput,
} from "@/prompts/blueprint/blueprint-generation.prompt";
import { findIdeaById } from "@/repositories/idea.repository";
import { findConceptById } from "@/repositories/concept.repository";
import {
  findBlueprintById,
  insertBlueprint,
  listBlueprintsForProject,
  loadBlueprintSourceRows,
  type BlueprintSourceRows,
} from "@/repositories/blueprint.repository";
import { generateStructured } from "@/services/ai.service";
import {
  beginIdempotentRequest,
  finishIdempotentRequest,
  hashRequestPayload,
} from "@/services/ai-idempotency.service";
import type { GenerateBlueprintBody, ListBlueprintsQuery } from "@/schemas/blueprint.schema";
import type {
  Blueprint,
  BlueprintContent,
  BlueprintListResult,
  BlueprintSnapshot,
  BlueprintSourceRef,
  GenerateBlueprintResult,
} from "@/types/blueprint";

/**
 * Phase 7 — innovation blueprint service.
 *
 * The blueprint CONTENT is always assembled deterministically from actual
 * stored records (RLS-scoped to the caller). Each section carries its source
 * record ids and version references; sections with no recorded data are listed
 * in `snapshot.missing` and never presented as established fact.
 *
 * An optional AI narrative (`includeNarrative: true`) summarises the snapshot
 * through the centralized AI service (preflight, quota/budget, durable
 * attempts, required idempotency key, one correction attempt). The narrative
 * prompt receives the snapshot as untrusted data and is instructed to say
 * explicitly when a section is missing; it is bounded before persistence.
 *
 * Every run creates a NEW immutable blueprint version (1, 2, 3, … per
 * project); earlier versions are never overwritten. `sourceBlueprintId` links
 * a regeneration to the version it was based on.
 */

export interface GenerateBlueprintServiceInput extends GenerateBlueprintBody {
  idempotencyKey?: string;
}

const NARRATIVE_SCOPE = "blueprint_generation";

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    : [];
}

/** Build the deterministic snapshot from RLS-scoped source rows. */
export function buildBlueprintSnapshot(
  rows: BlueprintSourceRows,
  focus: { ideaId?: string | null; conceptId?: string | null },
  generatedAt: string,
): BlueprintSnapshot {
  const project = rows.project;
  if (!project) throw notFound("Project");

  const ideas = focus.ideaId ? rows.ideas.filter((i) => i.id === focus.ideaId) : rows.ideas;
  const primaryIdea = ideas[0] ?? null;
  const ideaIds = new Set(ideas.map((i) => i.id));
  const ideaVersions = rows.ideaVersions.filter((v) => ideaIds.has(v.idea_id));
  const analyses = rows.analyses.filter((a) => ideaIds.has(a.idea_id));

  // Latest analyses by type (any review status; review status is preserved).
  const latestByType = new Map<string, (typeof analyses)[number]>();
  for (const analysis of analyses) {
    if (!latestByType.has(analysis.analysis_type)) {
      latestByType.set(analysis.analysis_type, analysis);
    }
  }

  const problemAnalysis = latestByType.get("problem_identification");
  const problemOutput = problemAnalysis ? asRecord(problemAnalysis.output) : null;
  const problemDefinition = problemAnalysis && problemOutput
    ? {
        analysisId: problemAnalysis.id,
        ideaVersionId: problemAnalysis.idea_version_id,
        reviewStatus: problemAnalysis.review_status,
        coreProblem: asString(problemOutput.coreProblem) ?? "",
        problemStatement: asString(problemOutput.problemStatement) ?? "",
        problemContext: asString(problemOutput.problemContext) ?? "",
        severity: asString(asRecord(problemOutput.severity)?.level),
        confidence: asString(asRecord(problemOutput.confidence)?.level),
      }
    : null;

  const dnaAnalysis = latestByType.get("idea_dna");
  const dnaOutput = dnaAnalysis ? asRecord(dnaAnalysis.output) : null;
  const ideaDna = dnaAnalysis && dnaOutput
    ? {
        analysisId: dnaAnalysis.id,
        ideaVersionId: dnaAnalysis.idea_version_id,
        reviewStatus: dnaAnalysis.review_status,
        corePurpose: asString(dnaOutput.corePurpose) ?? "",
        fundamentalMechanism: asString(dnaOutput.fundamentalMechanism) ?? "",
        differentiatingElements: asStringArray(dnaOutput.differentiatingElements),
        transformationDirections: asStringArray(dnaOutput.transformationDirections),
      }
    : null;

  const conceptIdsInScope = new Set(
    rows.concepts
      .filter((c) => focus.conceptId === undefined || focus.conceptId === null || c.id === focus.conceptId)
      .map((c) => c.id),
  );
  const evaluations = rows.evaluations.filter(
    (e) => e.concept_id === null || conceptIdsInScope.has(e.concept_id),
  );
  const evidence = rows.evidence.filter(
    (e) => e.concept_id === null || conceptIdsInScope.has(e.concept_id),
  );
  const selections = rows.selections.filter(
    (s) => ideaIds.has(s.idea_id) && (focus.conceptId ? s.concept_id === focus.conceptId : true),
  );
  const latestSelection = selections[0] ?? null;

  const conceptById = new Map(rows.concepts.map((c) => [c.id, c]));
  let selectedConcept = null;
  if (latestSelection) {
    const concept = conceptById.get(latestSelection.concept_id);
    if (concept) {
      selectedConcept = {
        id: concept.id,
        title: concept.title,
        description: concept.description,
        selectionId: latestSelection.id,
        selectedBy: latestSelection.selected_by,
        selectedAt: latestSelection.created_at,
        reason: latestSelection.reason,
      };
    }
  } else if (focus.conceptId) {
    const concept = conceptById.get(focus.conceptId);
    if (concept) {
      selectedConcept = {
        id: concept.id,
        title: concept.title,
        description: concept.description,
        selectionId: null,
        selectedBy: null,
        selectedAt: null,
        reason: null,
      };
    }
  }

  const alternativeConcepts = rows.concepts
    .filter((c) => c.id !== selectedConcept?.id)
    .map((c) => ({
      id: c.id,
      title: c.title,
      description: c.description,
      status: c.status,
      origin: c.origin,
      generationRunId: c.generation_run_id,
    }));

  const nodeTypeCounts: Record<string, number> = {};
  for (const node of rows.lineageNodes) {
    nodeTypeCounts[node.node_type] = (nodeTypeCounts[node.node_type] ?? 0) + 1;
  }

  const unresolvedQuestions: BlueprintSnapshot["unresolvedQuestions"] = [];
  if (problemAnalysis && problemOutput) {
    for (const question of asStringArray(problemOutput.validationQuestions)) {
      unresolvedQuestions.push({
        source: "problem_identification",
        analysisId: problemAnalysis.id,
        question,
      });
    }
  }
  if (dnaAnalysis && dnaOutput) {
    const provenance = asRecord(dnaOutput.provenance);
    for (const unknown of asStringArray(provenance?.unknowns)) {
      unresolvedQuestions.push({ source: "idea_dna", analysisId: dnaAnalysis.id, question: unknown });
    }
  }

  const snapshot: BlueprintSnapshot = {
    schemaVersion: "1.0",
    generatedAt,
    project: {
      id: project.id,
      name: project.name,
      description: project.description,
      status: project.status,
    },
    originalIdea: primaryIdea
      ? {
          id: primaryIdea.id,
          ideaVersionId:
            ideaVersions.find((v) => v.idea_id === primaryIdea.id && v.version_number === primaryIdea.current_version)
              ?.id ?? null,
          versionNumber: primaryIdea.current_version,
          title: primaryIdea.title,
          rawIdea: primaryIdea.raw_idea,
          problemDescription: primaryIdea.problem_description,
          targetUsers: primaryIdea.target_users,
          status: primaryIdea.status,
        }
      : null,
    ideaVersions: ideaVersions.map((v) => ({
      id: v.id,
      versionNumber: v.version_number,
      title: v.title,
      changeSummary: v.change_summary,
      createdAt: v.created_at,
    })),
    problemDefinition,
    ideaDna,
    analyses: analyses.map((a) => ({
      id: a.id,
      analysisType: a.analysis_type,
      ideaVersionId: a.idea_version_id,
      reviewStatus: a.review_status,
      promptId: a.prompt_id,
      promptVersion: a.prompt_version,
      createdAt: a.created_at,
    })),
    referenceSources: rows.references
      .filter((r) => r.idea_id === null || ideaIds.has(r.idea_id))
      .map((r) => ({
        id: r.id,
        title: r.title,
        sourceType: r.source_type,
        sourceUrl: r.source_url,
        author: r.author,
        publication: r.publication,
        status: r.status,
        origin: r.origin,
      })),
    extractedElements: rows.extractedElements.map((e) => ({
      id: e.id,
      referenceId: e.reference_id,
      label: e.label,
      elementType: e.element_type,
      content: e.content,
      origin: e.origin,
      extractionRunId: e.extraction_run_id,
    })),
    selectedConcept,
    alternativeConcepts,
    keyDecisions: rows.decisions
      .filter((d) => d.concept_id === null || conceptIdsInScope.has(d.concept_id))
      .map((d) => ({
        id: d.id,
        conceptId: d.concept_id,
        title: d.title,
        rationale: d.rationale,
        outcome: d.outcome,
        decidedBy: d.decided_by,
        decidedAt: d.decided_at,
      })),
    evaluationResults: evaluations.map((e) => ({
      id: e.id,
      conceptId: e.concept_id,
      ideaId: e.idea_id,
      evaluationType: e.evaluation_type,
      dataClassification: e.data_classification,
      validationOutcome: e.validation_outcome,
      title: e.title,
      score: e.score,
      sourceModel: e.source_model,
      createdAt: e.created_at,
    })),
    supportingEvidence: evidence.map((e) => ({
      id: e.id,
      evaluationId: e.evaluation_id,
      conceptId: e.concept_id,
      evidenceType: e.evidence_type,
      stance: e.stance,
      verificationStatus: e.verification_status,
      title: e.title,
      provenance: e.provenance,
      collectedAt: e.collected_at,
    })),
    assumptions: rows.assumptions
      .filter(
        (a) =>
          (a.idea_id === null || ideaIds.has(a.idea_id)) &&
          (a.concept_id === null || conceptIdsInScope.has(a.concept_id)),
      )
      .map((a) => ({
        id: a.id,
        statement: a.statement,
        status: a.status,
        validationRationale: a.validation_rationale,
        origin: a.origin,
      })),
    unresolvedQuestions,
    creativeLineageSummary: {
      nodeCount: rows.lineageNodes.length,
      edgeCount: rows.lineageEdges.length,
      nodeTypes: nodeTypeCounts,
      nodes: rows.lineageNodes.map((n) => ({
        id: n.id,
        nodeType: n.node_type,
        label: n.label,
        origin: n.origin,
        approvalStatus: n.approval_status,
        refTable: n.ref_table,
        refId: n.ref_id,
      })),
      edges: rows.lineageEdges.map((e) => ({
        id: e.id,
        sourceNodeId: e.source_node_id,
        targetNodeId: e.target_node_id,
        edgeType: e.edge_type,
        origin: e.origin,
        approvalStatus: e.approval_status,
      })),
    },
    missing: [],
    sourceRefs: [],
  };

  // Explicit missing-section markers (never filled with speculation).
  const missing: string[] = [];
  if (!snapshot.originalIdea) missing.push("original_idea");
  if (snapshot.ideaVersions.length === 0) missing.push("idea_version_history");
  if (!snapshot.problemDefinition) missing.push("problem_definition");
  if (!snapshot.ideaDna) missing.push("idea_dna");
  if (snapshot.referenceSources.length === 0) missing.push("reference_sources");
  if (snapshot.extractedElements.length === 0) missing.push("extracted_elements");
  if (!snapshot.selectedConcept) missing.push("selected_concept");
  if (snapshot.alternativeConcepts.length === 0) missing.push("alternative_concepts");
  if (snapshot.keyDecisions.length === 0) missing.push("key_decisions");
  if (snapshot.evaluationResults.length === 0) missing.push("evaluation_results");
  if (snapshot.supportingEvidence.length === 0) missing.push("supporting_evidence");
  if (snapshot.assumptions.length === 0) missing.push("assumptions");
  if (snapshot.unresolvedQuestions.length === 0) missing.push("unresolved_questions");
  if (snapshot.creativeLineageSummary.nodeCount === 0) missing.push("creative_lineage");
  if (snapshot.evaluationResults.every((e) => e.dataClassification === "ai_prediction") && snapshot.evaluationResults.length > 0) {
    missing.push("human_evaluation_results");
  }
  if (snapshot.supportingEvidence.length > 0 && snapshot.supportingEvidence.every((e) => e.verificationStatus !== "verified")) {
    missing.push("verified_evidence");
  }

  const sourceRefs: BlueprintSourceRef[] = [
    { table: "projects", id: project.id },
    ...ideas.map((i) => ({ table: "ideas", id: i.id })),
    ...ideaVersions.map((v) => ({ table: "idea_versions", id: v.id })),
    ...analyses.map((a) => ({ table: "idea_analyses", id: a.id })),
    ...snapshot.referenceSources.map((r) => ({ table: "references", id: r.id })),
    ...snapshot.extractedElements.map((e) => ({ table: "extracted_elements", id: e.id })),
    ...rows.concepts.map((c) => ({ table: "concepts", id: c.id })),
    ...selections.map((s) => ({ table: "concept_selections", id: s.id })),
    ...snapshot.keyDecisions.map((d) => ({ table: "decisions", id: d.id })),
    ...snapshot.evaluationResults.map((e) => ({ table: "evaluations", id: e.id })),
    ...snapshot.supportingEvidence.map((e) => ({ table: "evidence_records", id: e.id })),
    ...snapshot.assumptions.map((a) => ({ table: "assumptions", id: a.id })),
  ];

  snapshot.missing = missing;
  snapshot.sourceRefs = sourceRefs;
  return snapshot;
}

/** Deterministic hash (sha256) of the snapshot minus the generatedAt timestamp. */
export function hashBlueprintSnapshot(snapshot: BlueprintSnapshot): string {
  const { generatedAt: _generatedAt, ...rest } = snapshot;
  void _generatedAt;
  return createHash("sha256").update(JSON.stringify(rest)).digest("hex");
}

function defaultTitle(snapshot: BlueprintSnapshot, explicit?: string): string {
  const base = explicit ?? `Innovation blueprint: ${snapshot.project.name}`;
  return base.length > 200 ? base.slice(0, 200) : base;
}

export async function generateBlueprint(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  input: GenerateBlueprintServiceInput,
): Promise<GenerateBlueprintResult> {
  await requireProjectPermission(supabase, user, projectId, "content:write");

  // Validate focus targets belong to this project (RLS-scoped lookups).
  if (input.ideaId) {
    const idea = await findIdeaById(supabase, input.ideaId);
    if (!idea || idea.projectId !== projectId) throw notFound("Idea");
  }
  if (input.conceptId) {
    const concept = await findConceptById(supabase, input.conceptId);
    if (!concept || concept.projectId !== projectId) throw notFound("Concept");
  }
  let sourceBlueprint: Blueprint | null = null;
  if (input.sourceBlueprintId) {
    sourceBlueprint = await findBlueprintById(supabase, input.sourceBlueprintId);
    if (!sourceBlueprint || sourceBlueprint.projectId !== projectId) {
      throw notFound("Blueprint");
    }
  }

  const includeNarrative = input.includeNarrative;
  const limits = getAiLimits();

  // The AI narrative step performs paid provider calls: a required
  // idempotency key guards against duplicate runs/replays.
  let begin: { state: string; recordId: string; response: unknown } | null = null;
  if (includeNarrative) {
    if (!input.idempotencyKey) {
      throw validationError(
        [{ path: "Idempotency-Key", message: "The Idempotency-Key header is required when includeNarrative is true" }],
        "Missing Idempotency-Key header",
      );
    }
    const requestHash = hashRequestPayload({
      task: "blueprint_generation",
      projectId,
      ideaId: input.ideaId ?? null,
      conceptId: input.conceptId ?? null,
      sourceBlueprintId: input.sourceBlueprintId ?? null,
      title: input.title ?? null,
      promptId: blueprintNarrativePrompt.id,
      promptVersion: blueprintNarrativePrompt.version,
    });
    const began = await beginIdempotentRequest(supabase, {
      userId: user.id,
      projectId,
      scope: NARRATIVE_SCOPE,
      key: input.idempotencyKey,
      requestHash,
      leaseSeconds: limits.reservationLeaseSeconds,
    });
    if (began.state === "completed") {
      return { ...(began.response as Omit<GenerateBlueprintResult, "replay">), replay: true };
    }
    if (began.state === "in_progress") {
      throw conflict("An identical blueprint generation request is already in progress");
    }
    if (began.state === "conflict") {
      throw conflict("Idempotency key was already used with a different request");
    }
    begin = began;
  }

  try {
    const rows = await loadBlueprintSourceRows(supabase, projectId, {
      ideaId: input.ideaId ?? null,
    });
    const snapshot = buildBlueprintSnapshot(
      rows,
      { ideaId: input.ideaId ?? null, conceptId: input.conceptId ?? null },
      new Date().toISOString(),
    );
    const snapshotHash = hashBlueprintSnapshot(snapshot);

    let narrative: BlueprintContent["narrative"] = null;
    let generationType: "ai" | "manual" = "manual";
    let generationModel: string | null = null;
    let generationPromptVersion: string | null = null;
    let requestGroupId: string | null = null;
    let corrected = false;

    if (includeNarrative) {
      const userContent = buildUntrustedDataBlock(JSON.stringify(snapshot));
      if (blueprintNarrativePrompt.system.length + userContent.length > limits.maxInputChars) {
        throw validationError([
          { path: "blueprint", message: "Blueprint snapshot exceeds the configured AI input limit" },
        ]);
      }
      const result = await generateStructured(supabase, {
        task: "blueprint_generation",
        prompt: blueprintNarrativePrompt,
        userContent,
        actor: { userId: user.id, projectId },
        allowCorrectionRetry: true,
      });
      const bounded = blueprintNarrativeOutputSchema.safeParse(result.data);
      if (!bounded.success) {
        throw new AppError(
          "AI_INVALID_OUTPUT",
          "AI blueprint narrative did not match the expected format",
        );
      }
      const output: BlueprintNarrativeOutput = bounded.data;
      narrative = {
        output,
        modelId: result.modelId,
        promptId: blueprintNarrativePrompt.id,
        promptVersion: blueprintNarrativePrompt.version,
        corrected: result.corrected,
        requestGroupId: result.requestGroupId,
      };
      generationType = "ai";
      generationModel = result.modelId;
      generationPromptVersion = blueprintNarrativePrompt.version;
      requestGroupId = result.requestGroupId;
      corrected = result.corrected;
    }

    const content: BlueprintContent = { snapshot, narrative };

    let blueprint: Blueprint;
    try {
      blueprint = await insertBlueprint(supabase, {
        project_id: projectId,
        idea_id: input.ideaId ?? snapshot.originalIdea?.id ?? null,
        concept_id: input.conceptId ?? snapshot.selectedConcept?.id ?? null,
        source_blueprint_id: sourceBlueprint?.id ?? null,
        title: defaultTitle(snapshot, input.title),
        generation_type: generationType,
        content,
        generation_model: generationModel,
        generation_prompt_version: generationPromptVersion,
        request_group_id: requestGroupId,
        corrected,
        snapshot_hash: snapshotHash,
        created_by: user.id,
      });
    } catch (persistError) {
      throw translateIntegrityError(persistError);
    }

    const response: Omit<GenerateBlueprintResult, "replay"> = { blueprint };

    if (begin) {
      await finishIdempotentRequest(supabase, begin.recordId, {
        status: "completed",
        response,
        retentionSeconds: limits.idempotencyTtlSeconds,
      });
    }
    return { ...response, replay: false };
  } catch (error) {
    if (begin) {
      const errorCode = error instanceof AppError ? error.code : "INTERNAL_ERROR";
      await finishIdempotentRequest(supabase, begin.recordId, {
        status: "failed",
        errorCode,
        retentionSeconds: limits.idempotencyTtlSeconds,
      });
    }
    throw error;
  }
}

export async function listProjectBlueprints(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  query: ListBlueprintsQuery,
): Promise<BlueprintListResult> {
  await requireProjectPermission(supabase, user, projectId, "content:read");
  return listBlueprintsForProject(supabase, projectId, query);
}

export async function getBlueprint(
  supabase: AppSupabaseClient,
  user: User,
  blueprintId: string,
): Promise<Blueprint> {
  const blueprint = await findBlueprintById(supabase, blueprintId);
  if (!blueprint) throw notFound("Blueprint");
  await requireProjectPermission(supabase, user, blueprint.projectId, "content:read");
  return blueprint;
}
