import "server-only";
import type { User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { requireProjectPermission } from "@/lib/auth/authorization";
import { forbidden, notFound, validationError } from "@/lib/errors/app-error";
import { translateIntegrityError } from "@/lib/errors/database";
import { findConceptById, findConceptsByIds } from "@/repositories/concept.repository";
import { findIdeaById } from "@/repositories/idea.repository";
import { findIdeaVersion } from "@/repositories/idea-version.repository";
import { findEvidenceById } from "@/repositories/evaluation.repository";
import {
  deleteAssumptionById,
  deleteEvaluationById,
  deleteEvaluationCriterionById,
  deleteEvidenceById,
  findAssumptionById,
  findEvaluationById,
  findEvaluationCriterionById,
  findEvaluationsByConceptIds,
  insertAssumption,
  insertEvaluation,
  insertEvaluationCriterion,
  insertEvidenceRecord,
  listAssumptionsForProject,
  listEvaluationCriteria,
  listEvaluationsForProject,
  listEvidenceForProject,
  updateAssumptionById,
  updateEvaluationById,
  updateEvaluationCriterionById,
  updateEvidenceById,
} from "@/repositories/evaluation.repository";
import type {
  Assumption,
  AssumptionListResult,
  CompareEvaluationsResult,
  Evaluation,
  EvaluationCriterion,
  EvaluationCriterionListResult,
  EvaluationListResult,
  EvidenceListResult,
  EvidenceRecord,
} from "@/types/evaluation";
import type {
  AssumptionStatus,
  CompareEvaluationsInput,
  CreateAssumptionInput,
  CreateEvaluationCriterionInput,
  CreateEvaluationInput,
  CreateEvidenceInput,
  DataClassification,
  EvaluationType,
  EvidenceDecisionInput,
  ListAssumptionsQuery,
  ListEvaluationCriteriaQuery,
  ListEvaluationsQuery,
  ListEvidenceQuery,
  UpdateAssumptionInput,
  UpdateEvaluationCriterionInput,
  UpdateEvaluationInput,
  UpdateEvidenceInput,
  ValidateAssumptionInput,
} from "@/schemas/evaluation.schema";

/**
 * Phase 6 — evaluation, evidence and assumption service.
 *
 * Provenance rules enforced here and in the database:
 * - Actors (created_by, collected_by, validated_by, verified_by) are always
 *   the authenticated session user, never client-supplied.
 * - Humans may record user_provided / assumption / verified_fact evaluations;
 *   ai_prediction is reserved for the AI evaluation service (it requires a
 *   source model).
 * - A verified_fact evaluation requires at least one human-verified evidence
 *   record attached to it, so verified_fact can only be set after evidence is
 *   verified (create as user_provided/assumption first).
 * - Evidence starts unverified; verify/dispute/reset are explicit human
 *   decisions recorded with verified_by/verified_at.
 * - Assumption validation records the validator, timestamp and rationale.
 */

async function assertEvaluationTarget(
  supabase: AppSupabaseClient,
  projectId: string,
  target: { conceptId?: string | null; ideaId?: string | null; ideaVersionId?: string | null },
): Promise<{ ideaId: string | null }> {
  if (target.conceptId) {
    const concept = await findConceptById(supabase, target.conceptId);
    if (!concept || concept.projectId !== projectId) throw notFound("Concept");
  }
  if (target.ideaId) {
    const idea = await findIdeaById(supabase, target.ideaId);
    if (!idea || idea.projectId !== projectId) throw notFound("Idea");
  }
  if (target.ideaVersionId) {
    // findIdeaVersion needs the idea id; resolve the version's owning idea via
    // the RLS-scoped idea lookup chain.
    const ideaId = target.ideaId ?? null;
    if (!ideaId) {
      // Locate the idea from the version through a bounded lookup.
      const versionIdea = await findIdeaIdForVersion(supabase, target.ideaVersionId);
      if (!versionIdea) throw notFound("Idea version");
      const idea = await findIdeaById(supabase, versionIdea.ideaId);
      if (!idea || idea.projectId !== projectId) throw notFound("Idea version");
      return { ideaId: idea.id };
    }
    const version = await findIdeaVersion(supabase, ideaId, target.ideaVersionId);
    if (!version) throw notFound("Idea version");
  }
  return { ideaId: target.ideaId ?? null };
}

async function findIdeaIdForVersion(
  supabase: AppSupabaseClient,
  versionId: string,
): Promise<{ ideaId: string } | null> {
  const { data, error } = await supabase
    .from("idea_versions")
    .select("idea_id")
    .eq("id", versionId)
    .maybeSingle();
  if (error || !data) return null;
  return { ideaId: data.idea_id };
}

// ---------------------------------------------------------------------------
// Criteria
// ---------------------------------------------------------------------------

export async function createEvaluationCriterion(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  input: CreateEvaluationCriterionInput,
): Promise<EvaluationCriterion> {
  await requireProjectPermission(supabase, user, projectId, "content:write");
  try {
    return await insertEvaluationCriterion(supabase, {
      project_id: projectId,
      created_by: user.id,
      name: input.name,
      description: input.description ?? null,
      evaluation_type: input.evaluationType ?? null,
    });
  } catch (error) {
    throw translateIntegrityError(error);
  }
}

export async function listProjectEvaluationCriteria(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  query: ListEvaluationCriteriaQuery,
): Promise<EvaluationCriterionListResult> {
  await requireProjectPermission(supabase, user, projectId, "content:read");
  return listEvaluationCriteria(supabase, projectId, query);
}

export async function updateEvaluationCriterion(
  supabase: AppSupabaseClient,
  user: User,
  criterionId: string,
  input: UpdateEvaluationCriterionInput,
): Promise<EvaluationCriterion> {
  const criterion = await findEvaluationCriterionById(supabase, criterionId);
  if (!criterion) throw notFound("Evaluation criterion");
  await requireProjectPermission(supabase, user, criterion.projectId, "content:write");

  const patch: Parameters<typeof updateEvaluationCriterionById>[2] = {};
  if (input.name !== undefined) patch.name = input.name;
  if (input.description !== undefined) patch.description = input.description;
  if (input.evaluationType !== undefined) patch.evaluation_type = input.evaluationType;

  try {
    const updated = await updateEvaluationCriterionById(supabase, criterionId, patch);
    if (!updated) throw notFound("Evaluation criterion");
    return updated;
  } catch (error) {
    throw translateIntegrityError(error);
  }
}

export async function deleteEvaluationCriterion(
  supabase: AppSupabaseClient,
  user: User,
  criterionId: string,
): Promise<void> {
  const criterion = await findEvaluationCriterionById(supabase, criterionId);
  if (!criterion) throw notFound("Evaluation criterion");
  await requireProjectPermission(supabase, user, criterion.projectId, "content:write");
  const deleted = await deleteEvaluationCriterionById(supabase, criterionId);
  if (!deleted) throw notFound("Evaluation criterion");
}

// ---------------------------------------------------------------------------
// Evaluations
// ---------------------------------------------------------------------------

export async function createEvaluation(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  input: CreateEvaluationInput,
): Promise<Evaluation> {
  await requireProjectPermission(supabase, user, projectId, "content:write");

  const resolved = await assertEvaluationTarget(supabase, projectId, {
    conceptId: input.conceptId ?? null,
    ideaId: input.ideaId ?? null,
    ideaVersionId: input.ideaVersionId ?? null,
  });

  if (input.criterionId) {
    const criterion = await findEvaluationCriterionById(supabase, input.criterionId);
    if (!criterion || criterion.projectId !== projectId) throw notFound("Evaluation criterion");
  }

  if (input.dataClassification === "verified_fact") {
    throw validationError([
      {
        path: "dataClassification",
        message:
          "A verified_fact evaluation requires verified evidence; record it as user_provided or assumption first, attach and verify evidence, then reclassify",
      },
    ]);
  }

  try {
    return await insertEvaluation(supabase, {
      project_id: projectId,
      concept_id: input.conceptId ?? null,
      idea_id: resolved.ideaId ?? input.ideaId ?? null,
      idea_version_id: input.ideaVersionId ?? null,
      criterion_id: input.criterionId ?? null,
      evaluation_type: input.evaluationType,
      data_classification: input.dataClassification,
      validation_outcome: input.validationOutcome ?? null,
      title: input.title,
      content: input.content,
      score: input.score ?? null,
      source_model: null,
      source_url: input.sourceUrl ?? null,
      created_by: user.id,
    });
  } catch (error) {
    throw translateIntegrityError(error);
  }
}

export async function listProjectEvaluations(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  query: ListEvaluationsQuery,
): Promise<EvaluationListResult> {
  await requireProjectPermission(supabase, user, projectId, "content:read");
  return listEvaluationsForProject(supabase, projectId, query);
}

export async function getEvaluation(
  supabase: AppSupabaseClient,
  user: User,
  evaluationId: string,
): Promise<Evaluation> {
  const evaluation = await findEvaluationById(supabase, evaluationId);
  if (!evaluation) throw notFound("Evaluation");
  await requireProjectPermission(supabase, user, evaluation.projectId, "content:read");
  return evaluation;
}

export async function updateEvaluation(
  supabase: AppSupabaseClient,
  user: User,
  evaluationId: string,
  input: UpdateEvaluationInput,
): Promise<Evaluation> {
  const evaluation = await findEvaluationById(supabase, evaluationId);
  if (!evaluation) throw notFound("Evaluation");
  await requireProjectPermission(supabase, user, evaluation.projectId, "content:write");

  // Only human evaluations can be edited here; an AI prediction keeps its
  // source model and classification untouched.
  if (evaluation.sourceModel !== null) {
    throw forbidden("AI-generated evaluation suggestions cannot be rewritten by hand");
  }

  if (input.criterionId) {
    const criterion = await findEvaluationCriterionById(supabase, input.criterionId);
    if (!criterion || criterion.projectId !== evaluation.projectId) {
      throw notFound("Evaluation criterion");
    }
  }

  // Upgrading to verified_fact requires verified evidence on this evaluation
  // (also re-checked by the database trigger).
  if (
    input.dataClassification === "verified_fact" &&
    evaluation.dataClassification !== "verified_fact"
  ) {
    const evidence = await listEvidenceForProject(supabase, evaluation.projectId, {
      page: 1,
      pageSize: 1,
      order: "desc",
      evaluationId: evaluation.id,
      verificationStatus: "verified",
    });
    if (evidence.total === 0) {
      throw validationError([
        {
          path: "dataClassification",
          message: "A verified_fact evaluation requires at least one verified evidence record",
        },
      ]);
    }
  }

  const patch: Parameters<typeof updateEvaluationById>[2] = {};
  if (input.title !== undefined) patch.title = input.title;
  if (input.content !== undefined) patch.content = input.content;
  if (input.evaluationType !== undefined) patch.evaluation_type = input.evaluationType;
  if (input.dataClassification !== undefined) patch.data_classification = input.dataClassification;
  if (input.score !== undefined) patch.score = input.score;
  if (input.criterionId !== undefined) patch.criterion_id = input.criterionId;
  if (input.validationOutcome !== undefined) patch.validation_outcome = input.validationOutcome;
  if (input.sourceUrl !== undefined) patch.source_url = input.sourceUrl;

  try {
    const updated = await updateEvaluationById(supabase, evaluationId, patch);
    if (!updated) throw notFound("Evaluation");
    return updated;
  } catch (error) {
    throw translateIntegrityError(error);
  }
}

export async function deleteEvaluation(
  supabase: AppSupabaseClient,
  user: User,
  evaluationId: string,
): Promise<void> {
  const evaluation = await findEvaluationById(supabase, evaluationId);
  if (!evaluation) throw notFound("Evaluation");
  await requireProjectPermission(supabase, user, evaluation.projectId, "content:write");

  // AI evaluation predictions are immutable history (AI suggestions can never
  // be edited or deleted; only human evaluations can be removed).
  if (evaluation.sourceModel !== null) {
    throw forbidden("AI-generated evaluation suggestions cannot be edited or deleted");
  }

  try {
    const deleted = await deleteEvaluationById(supabase, evaluationId);
    if (!deleted) throw notFound("Evaluation");
  } catch (error) {
    throw translateIntegrityError(error);
  }
}

/**
 * Read-only comparison of stored evaluation results for 2..5 concepts of the
 * same project. Only stored scores/content are summarised — no score,
 * ranking or evidence is invented. Average scores are grouped by data
 * classification so AI predictions can never be confused with verified
 * results.
 */
export async function compareConceptEvaluations(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  input: CompareEvaluationsInput,
): Promise<CompareEvaluationsResult> {
  await requireProjectPermission(supabase, user, projectId, "content:read");

  const concepts = await findConceptsByIds(supabase, input.conceptIds);
  const byId = new Map(concepts.map((c) => [c.id, c]));
  for (const conceptId of input.conceptIds) {
    const concept = byId.get(conceptId);
    if (!concept || concept.projectId !== projectId) throw notFound("Concept");
  }

  const evaluations = await findEvaluationsByConceptIds(supabase, projectId, input.conceptIds);
  const evidence = await listEvidenceForProject(supabase, projectId, {
    page: 1,
    pageSize: 100,
    order: "desc",
  });

  const result: CompareEvaluationsResult = { projectId, concepts: [] };
  for (const conceptId of input.conceptIds) {
    const concept = byId.get(conceptId)!;
    const conceptEvaluations = evaluations.filter((e) => e.conceptId === conceptId);
    const conceptEvidence = evidence.records.filter((e) => e.conceptId === conceptId);

    const classifications: DataClassification[] = [
      "verified_fact",
      "user_provided",
      "assumption",
      "ai_prediction",
    ];
    const scoreSummary = classifications
      .map((dataClassification) => {
        const group = conceptEvaluations.filter((e) => e.dataClassification === dataClassification);
        const scored = group.filter((e) => e.score !== null);
        const averageScore =
          scored.length > 0
            ? Number(
                (
                  scored.reduce((sum, e) => sum + (e.score as number), 0) / scored.length
                ).toFixed(2),
              )
            : null;
        return {
          dataClassification,
          count: group.length,
          scoredCount: scored.length,
          averageScore,
        };
      })
      .filter((entry) => entry.count > 0);

    result.concepts.push({
      conceptId,
      title: concept.title,
      evaluationCount: conceptEvaluations.length,
      scoreSummary,
      evaluations: conceptEvaluations.map((e) => ({
        id: e.id,
        evaluationType: e.evaluationType,
        dataClassification: e.dataClassification,
        validationOutcome: e.validationOutcome,
        title: e.title,
        content: e.content,
        score: e.score,
        criterionId: e.criterionId,
        createdAt: e.createdAt,
      })),
      evidence: conceptEvidence.map((e) => ({
        id: e.id,
        stance: e.stance,
        evidenceType: e.evidenceType,
        verificationStatus: e.verificationStatus,
        title: e.title,
      })),
    });
  }
  return result;
}

// ---------------------------------------------------------------------------
// Evidence
// ---------------------------------------------------------------------------

export async function createEvidence(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  input: CreateEvidenceInput,
): Promise<EvidenceRecord> {
  await requireProjectPermission(supabase, user, projectId, "content:write");

  if (input.evaluationId) {
    const evaluation = await findEvaluationById(supabase, input.evaluationId);
    if (!evaluation || evaluation.projectId !== projectId) throw notFound("Evaluation");
  }
  if (input.conceptId) {
    const concept = await findConceptById(supabase, input.conceptId);
    if (!concept || concept.projectId !== projectId) throw notFound("Concept");
  }
  if (input.ideaId) {
    const idea = await findIdeaById(supabase, input.ideaId);
    if (!idea || idea.projectId !== projectId) throw notFound("Idea");
  }

  try {
    return await insertEvidenceRecord(supabase, {
      project_id: projectId,
      evaluation_id: input.evaluationId ?? null,
      concept_id: input.conceptId ?? null,
      idea_id: input.ideaId ?? null,
      evidence_type: input.evidenceType,
      stance: input.stance,
      title: input.title,
      description: input.description,
      provenance: input.provenance,
      source_url: input.sourceUrl ?? null,
      collected_by: user.id,
      collected_at: input.collectedAt ?? new Date().toISOString(),
    });
  } catch (error) {
    throw translateIntegrityError(error);
  }
}

export async function listProjectEvidence(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  query: ListEvidenceQuery,
): Promise<EvidenceListResult> {
  await requireProjectPermission(supabase, user, projectId, "content:read");
  return listEvidenceForProject(supabase, projectId, query);
}

export async function getEvidence(
  supabase: AppSupabaseClient,
  user: User,
  evidenceId: string,
): Promise<EvidenceRecord> {
  const evidence = await findEvidenceById(supabase, evidenceId);
  if (!evidence) throw notFound("Evidence");
  await requireProjectPermission(supabase, user, evidence.projectId, "content:read");
  return evidence;
}

export async function updateEvidence(
  supabase: AppSupabaseClient,
  user: User,
  evidenceId: string,
  input: UpdateEvidenceInput,
): Promise<EvidenceRecord> {
  const evidence = await findEvidenceById(supabase, evidenceId);
  if (!evidence) throw notFound("Evidence");
  await requireProjectPermission(supabase, user, evidence.projectId, "content:write");

  const patch: Parameters<typeof updateEvidenceById>[2] = {};
  if (input.title !== undefined) patch.title = input.title;
  if (input.description !== undefined) patch.description = input.description;
  if (input.provenance !== undefined) patch.provenance = input.provenance;
  if (input.evidenceType !== undefined) patch.evidence_type = input.evidenceType;
  if (input.sourceUrl !== undefined) patch.source_url = input.sourceUrl;
  if (input.stance !== undefined) patch.stance = input.stance;

  try {
    const updated = await updateEvidenceById(supabase, evidenceId, patch);
    if (!updated) throw notFound("Evidence");
    return updated;
  } catch (error) {
    throw translateIntegrityError(error);
  }
}

/**
 * Explicit human verification decision on an evidence record.
 * - verify: verification_status = verified, verified_by = caller, verified_at = now
 * - dispute: verification_status = disputed (verification metadata cleared)
 * - reset: verification_status = unverified (verification metadata cleared)
 */
export async function decideEvidence(
  supabase: AppSupabaseClient,
  user: User,
  evidenceId: string,
  input: EvidenceDecisionInput,
): Promise<EvidenceRecord> {
  const evidence = await findEvidenceById(supabase, evidenceId);
  if (!evidence) throw notFound("Evidence");
  await requireProjectPermission(supabase, user, evidence.projectId, "content:write");

  const patch =
    input.decision === "verify"
      ? {
          verification_status: "verified" as const,
          verified_by: user.id,
          verified_at: new Date().toISOString(),
        }
      : {
          verification_status: (input.decision === "dispute" ? "disputed" : "unverified") as
            | "disputed"
            | "unverified",
          verified_by: null,
          verified_at: null,
        };

  try {
    const updated = await updateEvidenceById(supabase, evidenceId, patch);
    if (!updated) throw notFound("Evidence");
    return updated;
  } catch (error) {
    throw translateIntegrityError(error);
  }
}

export async function deleteEvidence(
  supabase: AppSupabaseClient,
  user: User,
  evidenceId: string,
): Promise<void> {
  const evidence = await findEvidenceById(supabase, evidenceId);
  if (!evidence) throw notFound("Evidence");
  await requireProjectPermission(supabase, user, evidence.projectId, "content:write");
  try {
    const deleted = await deleteEvidenceById(supabase, evidenceId);
    if (!deleted) throw notFound("Evidence");
  } catch (error) {
    throw translateIntegrityError(error);
  }
}

// ---------------------------------------------------------------------------
// Assumptions
// ---------------------------------------------------------------------------

export async function createAssumption(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  input: CreateAssumptionInput,
): Promise<Assumption> {
  await requireProjectPermission(supabase, user, projectId, "content:write");

  if (input.ideaId) {
    const idea = await findIdeaById(supabase, input.ideaId);
    if (!idea || idea.projectId !== projectId) throw notFound("Idea");
  }
  if (input.conceptId) {
    const concept = await findConceptById(supabase, input.conceptId);
    if (!concept || concept.projectId !== projectId) throw notFound("Concept");
  }

  try {
    return await insertAssumption(supabase, {
      project_id: projectId,
      idea_id: input.ideaId ?? null,
      concept_id: input.conceptId ?? null,
      created_by: user.id,
      statement: input.statement,
    });
  } catch (error) {
    throw translateIntegrityError(error);
  }
}

export async function listProjectAssumptions(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  query: ListAssumptionsQuery,
): Promise<AssumptionListResult> {
  await requireProjectPermission(supabase, user, projectId, "content:read");
  return listAssumptionsForProject(supabase, projectId, query);
}

export async function updateAssumption(
  supabase: AppSupabaseClient,
  user: User,
  assumptionId: string,
  input: UpdateAssumptionInput,
): Promise<Assumption> {
  const assumption = await findAssumptionById(supabase, assumptionId);
  if (!assumption) throw notFound("Assumption");
  await requireProjectPermission(supabase, user, assumption.projectId, "content:write");
  const updated = await updateAssumptionById(supabase, assumptionId, {
    statement: input.statement,
  });
  if (!updated) throw notFound("Assumption");
  return updated;
}

export async function validateAssumption(
  supabase: AppSupabaseClient,
  user: User,
  assumptionId: string,
  input: ValidateAssumptionInput,
): Promise<Assumption> {
  const assumption = await findAssumptionById(supabase, assumptionId);
  if (!assumption) throw notFound("Assumption");
  await requireProjectPermission(supabase, user, assumption.projectId, "content:write");

  if (input.evidenceId) {
    const evidence = await findEvidenceById(supabase, input.evidenceId);
    if (!evidence || evidence.projectId !== assumption.projectId) throw notFound("Evidence");
  }

  const patch =
    input.status === "unverified"
      ? {
          status: "unverified" as AssumptionStatus,
          validation_rationale: null,
          validated_by: null,
          validated_at: null,
          evidence_id: null,
        }
      : {
          status: input.status,
          validation_rationale: input.rationale ?? null,
          validated_by: user.id,
          validated_at: new Date().toISOString(),
          evidence_id: input.evidenceId ?? null,
        };

  try {
    const updated = await updateAssumptionById(supabase, assumptionId, patch);
    if (!updated) throw notFound("Assumption");
    return updated;
  } catch (error) {
    throw translateIntegrityError(error);
  }
}

export async function deleteAssumption(
  supabase: AppSupabaseClient,
  user: User,
  assumptionId: string,
): Promise<void> {
  const assumption = await findAssumptionById(supabase, assumptionId);
  if (!assumption) throw notFound("Assumption");
  await requireProjectPermission(supabase, user, assumption.projectId, "content:write");
  const deleted = await deleteAssumptionById(supabase, assumptionId);
  if (!deleted) throw notFound("Assumption");
}

export type { EvaluationType };
