import "server-only";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { Tables, TablesInsert, TablesUpdate } from "@/types/database";
import { databaseError } from "@/lib/errors/database";
import { executePagedQuery } from "@/lib/api/paged-query";

import type {
  Assumption,
  AssumptionListResult,
  Evaluation,
  EvaluationCriterion,
  EvaluationCriterionListResult,
  EvaluationListResult,
  EvidenceListResult,
  EvidenceRecord,
} from "@/types/evaluation";
import type {
  AssumptionStatus,
  DataClassification,
  EvaluationType,
  EvidenceStance,
  EvidenceType,
  EvidenceVerificationStatus,
  ValidationOutcome,
} from "@/schemas/evaluation.schema";

/**
 * Repository for Phase 6 — evaluation criteria, evaluations, evidence and
 * assumptions. All reads/writes use the caller's RLS-scoped client; the
 * database triggers validate same-project links, actor identity and provenance
 * rules (verified evidence requires the verifying session user; verified_fact
 * evaluations require verified evidence; assumption validation requires a
 * validator and rationale).
 */

const CRITERION_COLUMNS =
  "id, project_id, created_by, name, description, evaluation_type, created_at, updated_at" as const;

const EVALUATION_COLUMNS =
  "id, project_id, concept_id, idea_id, idea_version_id, criterion_id, evaluation_type, data_classification, validation_outcome, title, content, score, source_model, source_url, suggestion_run_id, created_by, created_at, updated_at" as const;

const EVIDENCE_COLUMNS =
  "id, project_id, evaluation_id, concept_id, idea_id, evidence_type, stance, title, description, provenance, source_url, collected_by, collected_at, verification_status, verified_by, verified_at, created_at, updated_at" as const;

const ASSUMPTION_COLUMNS =
  "id, project_id, idea_id, concept_id, created_by, statement, origin, status, validation_rationale, validated_by, validated_at, evidence_id, created_at, updated_at" as const;

function mapCriterion(row: Tables<"evaluation_criteria">): EvaluationCriterion {
  return {
    id: row.id,
    projectId: row.project_id,
    createdBy: row.created_by,
    name: row.name,
    description: row.description,
    evaluationType: row.evaluation_type as EvaluationType | null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapEvaluation(row: Tables<"evaluations">): Evaluation {
  return {
    id: row.id,
    projectId: row.project_id,
    conceptId: row.concept_id,
    ideaId: row.idea_id,
    ideaVersionId: row.idea_version_id,
    criterionId: row.criterion_id,
    evaluationType: row.evaluation_type as EvaluationType,
    dataClassification: row.data_classification as DataClassification,
    validationOutcome: row.validation_outcome as ValidationOutcome | null,
    title: row.title,
    content: row.content,
    score: row.score,
    sourceModel: row.source_model,
    sourceUrl: row.source_url,
    suggestionRunId: row.suggestion_run_id,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapEvidence(row: Tables<"evidence_records">): EvidenceRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    evaluationId: row.evaluation_id,
    conceptId: row.concept_id,
    ideaId: row.idea_id,
    evidenceType: row.evidence_type as EvidenceType,
    stance: row.stance as EvidenceStance,
    title: row.title,
    description: row.description,
    provenance: row.provenance,
    sourceUrl: row.source_url,
    collectedBy: row.collected_by,
    collectedAt: row.collected_at,
    verificationStatus: row.verification_status as EvidenceVerificationStatus,
    verifiedBy: row.verified_by,
    verifiedAt: row.verified_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAssumption(row: Tables<"assumptions">): Assumption {
  return {
    id: row.id,
    projectId: row.project_id,
    ideaId: row.idea_id,
    conceptId: row.concept_id,
    createdBy: row.created_by,
    statement: row.statement,
    origin: row.origin,
    status: row.status as AssumptionStatus,
    validationRationale: row.validation_rationale,
    validatedBy: row.validated_by,
    validatedAt: row.validated_at,
    evidenceId: row.evidence_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// ---------------------------------------------------------------------------
// Criteria
// ---------------------------------------------------------------------------

export async function insertEvaluationCriterion(
  supabase: AppSupabaseClient,
  input: Pick<
    TablesInsert<"evaluation_criteria">,
    "project_id" | "created_by" | "name" | "description" | "evaluation_type"
  >,
): Promise<EvaluationCriterion> {
  const { data, error } = await supabase
    .from("evaluation_criteria")
    .insert(input)
    .select(CRITERION_COLUMNS)
    .single();
  if (error) throw databaseError("evaluation_criteria.insert", error);
  return mapCriterion(data);
}

export async function findEvaluationCriterionById(
  supabase: AppSupabaseClient,
  criterionId: string,
): Promise<EvaluationCriterion | null> {
  const { data, error } = await supabase
    .from("evaluation_criteria")
    .select(CRITERION_COLUMNS)
    .eq("id", criterionId)
    .maybeSingle();
  if (error) throw databaseError("evaluation_criteria.find", error);
  return data ? mapCriterion(data) : null;
}

export async function listEvaluationCriteria(
  supabase: AppSupabaseClient,
  projectId: string,
  query: { page: number; pageSize: number; order: "asc" | "desc"; evaluationType?: EvaluationType },
): Promise<EvaluationCriterionListResult> {
  let request = supabase
    .from("evaluation_criteria")
    .select(CRITERION_COLUMNS, { count: "exact" })
    .eq("project_id", projectId);
  if (query.evaluationType) request = request.eq("evaluation_type", query.evaluationType);

  const { rows, total } = await executePagedQuery<Tables<"evaluation_criteria">>(
    request.order("name", { ascending: query.order === "asc" }),
    query.page,
    query.pageSize,
    "evaluation_criteria.list",
  );
  return { criteria: rows.map(mapCriterion), total };
}

export async function updateEvaluationCriterionById(
  supabase: AppSupabaseClient,
  criterionId: string,
  patch: Pick<TablesUpdate<"evaluation_criteria">, "name" | "description" | "evaluation_type">,
): Promise<EvaluationCriterion | null> {
  const { data, error } = await supabase
    .from("evaluation_criteria")
    .update(patch)
    .eq("id", criterionId)
    .select(CRITERION_COLUMNS)
    .maybeSingle();
  if (error) throw databaseError("evaluation_criteria.update", error);
  return data ? mapCriterion(data) : null;
}

export async function deleteEvaluationCriterionById(
  supabase: AppSupabaseClient,
  criterionId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("evaluation_criteria")
    .delete()
    .eq("id", criterionId)
    .select("id");
  if (error) throw databaseError("evaluation_criteria.delete", error);
  return (data ?? []).length > 0;
}

// ---------------------------------------------------------------------------
// Evaluations
// ---------------------------------------------------------------------------

export async function insertEvaluation(
  supabase: AppSupabaseClient,
  input: Pick<
    TablesInsert<"evaluations">,
    | "project_id"
    | "concept_id"
    | "idea_id"
    | "idea_version_id"
    | "criterion_id"
    | "evaluation_type"
    | "data_classification"
    | "validation_outcome"
    | "title"
    | "content"
    | "score"
    | "source_model"
    | "source_url"
    | "created_by"
  >,
): Promise<Evaluation> {
  const { data, error } = await supabase
    .from("evaluations")
    .insert(input)
    .select(EVALUATION_COLUMNS)
    .single();
  if (error) throw databaseError("evaluations.insert", error);
  return mapEvaluation(data);
}

export async function findEvaluationById(
  supabase: AppSupabaseClient,
  evaluationId: string,
): Promise<Evaluation | null> {
  const { data, error } = await supabase
    .from("evaluations")
    .select(EVALUATION_COLUMNS)
    .eq("id", evaluationId)
    .maybeSingle();
  if (error) throw databaseError("evaluations.find", error);
  return data ? mapEvaluation(data) : null;
}

export async function listEvaluationsForProject(
  supabase: AppSupabaseClient,
  projectId: string,
  query: {
    page: number;
    pageSize: number;
    order: "asc" | "desc";
    evaluationType?: EvaluationType;
    dataClassification?: DataClassification;
    criterionId?: string;
    conceptId?: string;
    ideaId?: string;
    suggestionRunId?: string;
  },
): Promise<EvaluationListResult> {
  let request = supabase
    .from("evaluations")
    .select(EVALUATION_COLUMNS, { count: "exact" })
    .eq("project_id", projectId);
  if (query.evaluationType) request = request.eq("evaluation_type", query.evaluationType);
  if (query.dataClassification) request = request.eq("data_classification", query.dataClassification);
  if (query.criterionId) request = request.eq("criterion_id", query.criterionId);
  if (query.conceptId) request = request.eq("concept_id", query.conceptId);
  if (query.ideaId) request = request.eq("idea_id", query.ideaId);
  if (query.suggestionRunId) request = request.eq("suggestion_run_id", query.suggestionRunId);

  const { rows, total } = await executePagedQuery<Tables<"evaluations">>(
    request.order("created_at", { ascending: query.order === "asc" }),
    query.page,
    query.pageSize,
    "evaluations.list",
  );
  return { evaluations: rows.map(mapEvaluation), total };
}

export async function findEvaluationsByConceptIds(
  supabase: AppSupabaseClient,
  projectId: string,
  conceptIds: string[],
): Promise<Evaluation[]> {
  if (conceptIds.length === 0) return [];
  const quoted = conceptIds.map((id) => `"${id}"`).join(",");
  const { data, error } = await supabase
    .from("evaluations")
    .select(EVALUATION_COLUMNS)
    .eq("project_id", projectId)
    .or(`concept_id.in.(${quoted}),idea_id.in.(${quoted})`);
  if (error) throw databaseError("evaluations.find_by_concepts", error);
  // Only rows explicitly attached to the requested concepts are comparable.
  const wanted = new Set(conceptIds);
  return ((data ?? []) as Tables<"evaluations">[])
    .map(mapEvaluation)
    .filter((e) => e.conceptId !== null && wanted.has(e.conceptId));
}

export async function updateEvaluationById(
  supabase: AppSupabaseClient,
  evaluationId: string,
  patch: Pick<
    TablesUpdate<"evaluations">,
    | "title"
    | "content"
    | "evaluation_type"
    | "data_classification"
    | "validation_outcome"
    | "score"
    | "criterion_id"
    | "source_url"
  >,
): Promise<Evaluation | null> {
  const { data, error } = await supabase
    .from("evaluations")
    .update(patch)
    .eq("id", evaluationId)
    .select(EVALUATION_COLUMNS)
    .maybeSingle();
  if (error) throw databaseError("evaluations.update", error);
  return data ? mapEvaluation(data) : null;
}

export async function deleteEvaluationById(
  supabase: AppSupabaseClient,
  evaluationId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("evaluations")
    .delete()
    .eq("id", evaluationId)
    .select("id");
  if (error) throw databaseError("evaluations.delete", error);
  return (data ?? []).length > 0;
}

// ---------------------------------------------------------------------------
// Evidence
// ---------------------------------------------------------------------------

export async function insertEvidenceRecord(
  supabase: AppSupabaseClient,
  input: Pick<
    TablesInsert<"evidence_records">,
    | "project_id"
    | "evaluation_id"
    | "concept_id"
    | "idea_id"
    | "evidence_type"
    | "stance"
    | "title"
    | "description"
    | "provenance"
    | "source_url"
    | "collected_by"
    | "collected_at"
  >,
): Promise<EvidenceRecord> {
  const { data, error } = await supabase
    .from("evidence_records")
    .insert({ ...input, verification_status: "unverified" })
    .select(EVIDENCE_COLUMNS)
    .single();
  if (error) throw databaseError("evidence_records.insert", error);
  return mapEvidence(data);
}

export async function findEvidenceById(
  supabase: AppSupabaseClient,
  evidenceId: string,
): Promise<EvidenceRecord | null> {
  const { data, error } = await supabase
    .from("evidence_records")
    .select(EVIDENCE_COLUMNS)
    .eq("id", evidenceId)
    .maybeSingle();
  if (error) throw databaseError("evidence_records.find", error);
  return data ? mapEvidence(data) : null;
}

export async function listEvidenceForProject(
  supabase: AppSupabaseClient,
  projectId: string,
  query: {
    page: number;
    pageSize: number;
    order: "asc" | "desc";
    evaluationId?: string;
    conceptId?: string;
    ideaId?: string;
    evidenceType?: EvidenceType;
    stance?: EvidenceStance;
    verificationStatus?: EvidenceVerificationStatus;
  },
): Promise<EvidenceListResult> {
  let request = supabase
    .from("evidence_records")
    .select(EVIDENCE_COLUMNS, { count: "exact" })
    .eq("project_id", projectId);
  if (query.evaluationId) request = request.eq("evaluation_id", query.evaluationId);
  if (query.conceptId) request = request.eq("concept_id", query.conceptId);
  if (query.ideaId) request = request.eq("idea_id", query.ideaId);
  if (query.evidenceType) request = request.eq("evidence_type", query.evidenceType);
  if (query.stance) request = request.eq("stance", query.stance);
  if (query.verificationStatus) {
    request = request.eq("verification_status", query.verificationStatus);
  }

  const { rows, total } = await executePagedQuery<Tables<"evidence_records">>(
    request.order("collected_at", { ascending: query.order === "asc" }),
    query.page,
    query.pageSize,
    "evidence_records.list",
  );
  return { records: rows.map(mapEvidence), total };
}

export async function updateEvidenceById(
  supabase: AppSupabaseClient,
  evidenceId: string,
  patch: Pick<
    TablesUpdate<"evidence_records">,
    | "title"
    | "description"
    | "provenance"
    | "evidence_type"
    | "source_url"
    | "stance"
    | "verification_status"
    | "verified_by"
    | "verified_at"
  >,
): Promise<EvidenceRecord | null> {
  const { data, error } = await supabase
    .from("evidence_records")
    .update(patch)
    .eq("id", evidenceId)
    .select(EVIDENCE_COLUMNS)
    .maybeSingle();
  if (error) throw databaseError("evidence_records.update", error);
  return data ? mapEvidence(data) : null;
}

export async function deleteEvidenceById(
  supabase: AppSupabaseClient,
  evidenceId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("evidence_records")
    .delete()
    .eq("id", evidenceId)
    .select("id");
  if (error) throw databaseError("evidence_records.delete", error);
  return (data ?? []).length > 0;
}

// ---------------------------------------------------------------------------
// Assumptions
// ---------------------------------------------------------------------------

export async function insertAssumption(
  supabase: AppSupabaseClient,
  input: Pick<
    TablesInsert<"assumptions">,
    "project_id" | "idea_id" | "concept_id" | "created_by" | "statement"
  >,
): Promise<Assumption> {
  const { data, error } = await supabase
    .from("assumptions")
    .insert({ ...input, origin: "human", status: "unverified" })
    .select(ASSUMPTION_COLUMNS)
    .single();
  if (error) throw databaseError("assumptions.insert", error);
  return mapAssumption(data);
}

export async function findAssumptionById(
  supabase: AppSupabaseClient,
  assumptionId: string,
): Promise<Assumption | null> {
  const { data, error } = await supabase
    .from("assumptions")
    .select(ASSUMPTION_COLUMNS)
    .eq("id", assumptionId)
    .maybeSingle();
  if (error) throw databaseError("assumptions.find", error);
  return data ? mapAssumption(data) : null;
}

export async function listAssumptionsForProject(
  supabase: AppSupabaseClient,
  projectId: string,
  query: {
    page: number;
    pageSize: number;
    order: "asc" | "desc";
    ideaId?: string;
    conceptId?: string;
    status?: AssumptionStatus;
  },
): Promise<AssumptionListResult> {
  let request = supabase
    .from("assumptions")
    .select(ASSUMPTION_COLUMNS, { count: "exact" })
    .eq("project_id", projectId);
  if (query.ideaId) request = request.eq("idea_id", query.ideaId);
  if (query.conceptId) request = request.eq("concept_id", query.conceptId);
  if (query.status) request = request.eq("status", query.status);

  const { rows, total } = await executePagedQuery<Tables<"assumptions">>(
    request.order("created_at", { ascending: query.order === "asc" }),
    query.page,
    query.pageSize,
    "assumptions.list",
  );
  return { assumptions: rows.map(mapAssumption), total };
}

export async function updateAssumptionById(
  supabase: AppSupabaseClient,
  assumptionId: string,
  patch: Pick<
    TablesUpdate<"assumptions">,
    | "statement"
    | "status"
    | "validation_rationale"
    | "validated_by"
    | "validated_at"
    | "evidence_id"
  >,
): Promise<Assumption | null> {
  const { data, error } = await supabase
    .from("assumptions")
    .update(patch)
    .eq("id", assumptionId)
    .select(ASSUMPTION_COLUMNS)
    .maybeSingle();
  if (error) throw databaseError("assumptions.update", error);
  return data ? mapAssumption(data) : null;
}

export async function deleteAssumptionById(
  supabase: AppSupabaseClient,
  assumptionId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("assumptions")
    .delete()
    .eq("id", assumptionId)
    .select("id");
  if (error) throw databaseError("assumptions.delete", error);
  return (data ?? []).length > 0;
}
