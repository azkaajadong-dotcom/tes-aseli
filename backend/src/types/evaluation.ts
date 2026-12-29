import type {
  AssumptionStatus,
  DataClassification,
  EvaluationType,
  EvidenceStance,
  EvidenceType,
  EvidenceVerificationStatus,
  ValidationOutcome,
} from "@/schemas/evaluation.schema";
import type { LineageOrigin } from "@/types/common";

/** Domain types for Phase 6 — evaluations, evidence and assumptions. */

export interface EvaluationCriterion {
  id: string;
  projectId: string;
  createdBy: string | null;
  name: string;
  description: string | null;
  evaluationType: EvaluationType | null;
  createdAt: string;
  updatedAt: string;
}

export interface EvaluationCriterionListResult {
  criteria: EvaluationCriterion[];
  total: number;
}

export interface Evaluation {
  id: string;
  projectId: string;
  conceptId: string | null;
  ideaId: string | null;
  ideaVersionId: string | null;
  criterionId: string | null;
  evaluationType: EvaluationType;
  dataClassification: DataClassification;
  validationOutcome: ValidationOutcome | null;
  title: string;
  content: string;
  score: number | null;
  sourceModel: string | null;
  sourceUrl: string | null;
  /** Set for AI evaluation suggestions (Phase R3); links to the suggestion run. */
  suggestionRunId: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EvaluationListResult {
  evaluations: Evaluation[];
  total: number;
}

export interface EvidenceRecord {
  id: string;
  projectId: string;
  evaluationId: string | null;
  conceptId: string | null;
  ideaId: string | null;
  evidenceType: EvidenceType;
  stance: EvidenceStance;
  title: string;
  description: string;
  provenance: string;
  sourceUrl: string | null;
  collectedBy: string | null;
  collectedAt: string;
  verificationStatus: EvidenceVerificationStatus;
  verifiedBy: string | null;
  verifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EvidenceListResult {
  records: EvidenceRecord[];
  total: number;
}

export interface EvidenceDecisionResult {
  evidence: EvidenceRecord;
  /** Optional reviewer note (not persisted on the record; echoed for the caller). */
  note: string | null;
}

export interface Assumption {
  id: string;
  projectId: string;
  ideaId: string | null;
  conceptId: string | null;
  createdBy: string | null;
  statement: string;
  origin: LineageOrigin;
  status: AssumptionStatus;
  validationRationale: string | null;
  validatedBy: string | null;
  validatedAt: string | null;
  evidenceId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AssumptionListResult {
  assumptions: Assumption[];
  total: number;
}

export interface CompareEvaluationsResult {
  projectId: string;
  concepts: Array<{
    conceptId: string;
    title: string;
    evaluationCount: number;
    /** Stored score summary per data classification (derived only from stored scores). */
    scoreSummary: Array<{
      dataClassification: DataClassification;
      count: number;
      scoredCount: number;
      averageScore: number | null;
    }>;
    evaluations: Array<{
      id: string;
      evaluationType: EvaluationType;
      dataClassification: DataClassification;
      validationOutcome: ValidationOutcome | null;
      title: string;
      content: string;
      score: number | null;
      criterionId: string | null;
      createdAt: string;
    }>;
    evidence: Array<{
      id: string;
      stance: EvidenceStance;
      evidenceType: EvidenceType;
      verificationStatus: EvidenceVerificationStatus;
      title: string;
    }>;
  }>;
}
