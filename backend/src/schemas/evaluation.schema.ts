import { z } from "zod";
import { pageParamSchema, pageSizeParamSchema } from "@/lib/api/pagination";
import { uuidSchema, textSchema, httpUrlSchema } from "@/schemas/common.schema";

/**
 * Evaluation, evidence and assumption schemas (Phase 6).
 *
 * Fields mirror public.evaluation_criteria, evaluations, evidence_records and
 * assumptions. Provenance rules:
 * - The actor (created_by / collected_by / validated_by / verified_by) always
 *   comes from the verified session, never from the request body.
 * - `dataClass` for human submissions is limited to user_provided, assumption
 *   or verified_fact. `ai_prediction` is only produced by the AI evaluation
 *   suggestion service (it requires a source model).
 * - verification_status starts 'unverified' and only changes through the
 *   explicit human evidence decision endpoint.
 * - assumption validation always records the validator (session user),
 *   timestamp and a required rationale.
 */

export const EVALUATION_TYPES = [
  "feasibility",
  "user_feedback",
  "testing",
  "risk",
  "sustainability",
  "improvement",
] as const;
export type EvaluationType = (typeof EVALUATION_TYPES)[number];

/** Classifications a human may assign directly. ai_prediction is AI-only. */
export const HUMAN_DATA_CLASSIFICATIONS = [
  "user_provided",
  "assumption",
  "verified_fact",
] as const;
export const DATA_CLASSIFICATIONS = [
  "verified_fact",
  "user_provided",
  "assumption",
  "ai_prediction",
] as const;
export type DataClassification = (typeof DATA_CLASSIFICATIONS)[number];

export const VALIDATION_OUTCOMES = [
  "validated",
  "partially_validated",
  "invalidated",
  "inconclusive",
] as const;
export type ValidationOutcome = (typeof VALIDATION_OUTCOMES)[number];

export const EVIDENCE_TYPES = [
  "user_test",
  "measurement",
  "external_source",
  "observation",
  "other",
] as const;
export type EvidenceType = (typeof EVIDENCE_TYPES)[number];

export const EVIDENCE_STANCES = ["supports", "contradicts", "mixed", "unclear"] as const;
export type EvidenceStance = (typeof EVIDENCE_STANCES)[number];

export const EVIDENCE_VERIFICATION_STATUSES = ["unverified", "verified", "disputed"] as const;
export type EvidenceVerificationStatus = (typeof EVIDENCE_VERIFICATION_STATUSES)[number];

export const ASSUMPTION_STATUSES = ["unverified", "supported", "refuted", "inconclusive"] as const;
export type AssumptionStatus = (typeof ASSUMPTION_STATUSES)[number];

const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be at most ${max} characters`)
    .nullable()
    .optional();

// ---------------------------------------------------------------------------
// Evaluation criteria
// ---------------------------------------------------------------------------

export const createEvaluationCriterionSchema = z
  .object({
    name: textSchema(1, 200, "Name"),
    description: optionalText(2000, "Description"),
    evaluationType: z.enum(EVALUATION_TYPES).nullable().optional(),
  })
  .strict();

export const updateEvaluationCriterionSchema = z
  .object({
    name: textSchema(1, 200, "Name").optional(),
    description: optionalText(2000, "Description"),
    evaluationType: z.enum(EVALUATION_TYPES).nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field must be provided",
  });

export const listEvaluationCriteriaQuerySchema = z
  .object({
    page: pageParamSchema,
    pageSize: pageSizeParamSchema,
    evaluationType: z.enum(EVALUATION_TYPES).optional(),
    order: z.enum(["asc", "desc"]).default("asc"),
  })
  .strict();

// ---------------------------------------------------------------------------
// Evaluations
// ---------------------------------------------------------------------------

export const createEvaluationSchema = z
  .object({
    title: textSchema(1, 200, "Title"),
    content: textSchema(1, 10000, "Content"),
    evaluationType: z.enum(EVALUATION_TYPES),
    dataClassification: z.enum(HUMAN_DATA_CLASSIFICATIONS),
    score: z.number().min(0).max(100).nullable().optional(),
    criterionId: uuidSchema.nullable().optional(),
    ideaId: uuidSchema.nullable().optional(),
    ideaVersionId: uuidSchema.nullable().optional(),
    conceptId: uuidSchema.nullable().optional(),
    validationOutcome: z.enum(VALIDATION_OUTCOMES).nullable().optional(),
    sourceUrl: httpUrlSchema.max(2048).nullable().optional(),
  })
  .strict();

export const updateEvaluationSchema = z
  .object({
    title: textSchema(1, 200, "Title").optional(),
    content: textSchema(1, 10000, "Content").optional(),
    evaluationType: z.enum(EVALUATION_TYPES).optional(),
    dataClassification: z.enum(HUMAN_DATA_CLASSIFICATIONS).optional(),
    score: z.number().min(0).max(100).nullable().optional(),
    criterionId: uuidSchema.nullable().optional(),
    validationOutcome: z.enum(VALIDATION_OUTCOMES).nullable().optional(),
    sourceUrl: httpUrlSchema.max(2048).nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field must be provided",
  });

export const listEvaluationsQuerySchema = z
  .object({
    page: pageParamSchema,
    pageSize: pageSizeParamSchema,
    evaluationType: z.enum(EVALUATION_TYPES).optional(),
    dataClassification: z.enum(DATA_CLASSIFICATIONS).optional(),
    criterionId: uuidSchema.optional(),
    conceptId: uuidSchema.optional(),
    ideaId: uuidSchema.optional(),
    order: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

export const compareEvaluationsSchema = z
  .object({
    conceptIds: z
      .array(uuidSchema)
      .min(2, "At least two concepts are required to compare")
      .max(5, "At most five concepts can be compared at once"),
  })
  .strict()
  .refine((value) => new Set(value.conceptIds).size === value.conceptIds.length, {
    message: "Concept ids must be unique",
  });

/** Filters accepted by the read-only evaluation comparison endpoint. */
export const compareEvaluationsQuerySchema = z
  .object({
    conceptIds: z
      .string()
      .trim()
      .min(1, "conceptIds is required")
      .transform((value) => value.split(",").map((part) => part.trim()))
      .pipe(z.array(uuidSchema).min(2).max(5))
      .refine((ids) => new Set(ids).size === ids.length, {
        message: "Concept ids must be unique",
      }),
  })
  .strict();

// ---------------------------------------------------------------------------
// Evidence
// ---------------------------------------------------------------------------

export const createEvidenceSchema = z
  .object({
    title: textSchema(1, 200, "Title"),
    description: textSchema(1, 5000, "Description"),
    provenance: textSchema(1, 2000, "Provenance"),
    evidenceType: z.enum(EVIDENCE_TYPES).default("other"),
    sourceUrl: httpUrlSchema.max(2048).nullable().optional(),
    stance: z.enum(EVIDENCE_STANCES).default("unclear"),
    evaluationId: uuidSchema.nullable().optional(),
    conceptId: uuidSchema.nullable().optional(),
    ideaId: uuidSchema.nullable().optional(),
    collectedAt: z.iso
      .datetime({ offset: true })
      .refine((value) => new Date(value).getTime() <= Date.now() + 60_000, {
        message: "collectedAt cannot be in the future",
      })
      .optional(),
  })
  .strict();

export const updateEvidenceSchema = z
  .object({
    title: textSchema(1, 200, "Title").optional(),
    description: textSchema(1, 5000, "Description").optional(),
    provenance: textSchema(1, 2000, "Provenance").optional(),
    evidenceType: z.enum(EVIDENCE_TYPES).optional(),
    sourceUrl: httpUrlSchema.max(2048).nullable().optional(),
    stance: z.enum(EVIDENCE_STANCES).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field must be provided",
  });

export const evidenceDecisionSchema = z
  .object({
    decision: z.enum(["verify", "dispute", "reset"]),
    note: z.string().trim().max(2000).optional(),
  })
  .strict();

export const listEvidenceQuerySchema = z
  .object({
    page: pageParamSchema,
    pageSize: pageSizeParamSchema,
    evaluationId: uuidSchema.optional(),
    conceptId: uuidSchema.optional(),
    ideaId: uuidSchema.optional(),
    evidenceType: z.enum(EVIDENCE_TYPES).optional(),
    stance: z.enum(EVIDENCE_STANCES).optional(),
    verificationStatus: z.enum(EVIDENCE_VERIFICATION_STATUSES).optional(),
    order: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

// ---------------------------------------------------------------------------
// Assumptions
// ---------------------------------------------------------------------------

export const createAssumptionSchema = z
  .object({
    statement: textSchema(1, 3000, "Statement"),
    ideaId: uuidSchema.nullable().optional(),
    conceptId: uuidSchema.nullable().optional(),
  })
  .strict();

export const updateAssumptionSchema = z
  .object({
    statement: textSchema(1, 3000, "Statement").optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field must be provided",
  });

export const validateAssumptionSchema = z
  .object({
    status: z.enum(ASSUMPTION_STATUSES),
    rationale: z.string().trim().max(3000).optional(),
    evidenceId: uuidSchema.nullable().optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.status !== "unverified" && (!value.rationale || value.rationale.length === 0)) {
      ctx.addIssue({
        code: "custom",
        path: ["rationale"],
        message: "A validation rationale is required",
      });
    }
  });

export const listAssumptionsQuerySchema = z
  .object({
    page: pageParamSchema,
    pageSize: pageSizeParamSchema,
    ideaId: uuidSchema.optional(),
    conceptId: uuidSchema.optional(),
    status: z.enum(ASSUMPTION_STATUSES).optional(),
    order: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

export type CreateEvaluationCriterionInput = z.infer<typeof createEvaluationCriterionSchema>;
export type UpdateEvaluationCriterionInput = z.infer<typeof updateEvaluationCriterionSchema>;
export type ListEvaluationCriteriaQuery = z.infer<typeof listEvaluationCriteriaQuerySchema>;
export type CreateEvaluationInput = z.infer<typeof createEvaluationSchema>;
export type UpdateEvaluationInput = z.infer<typeof updateEvaluationSchema>;
export type ListEvaluationsQuery = z.infer<typeof listEvaluationsQuerySchema>;
export type CompareEvaluationsInput = z.infer<typeof compareEvaluationsSchema>;
export type CompareEvaluationsQuery = z.infer<typeof compareEvaluationsQuerySchema>;
export type CreateEvidenceInput = z.infer<typeof createEvidenceSchema>;
export type UpdateEvidenceInput = z.infer<typeof updateEvidenceSchema>;
export type EvidenceDecisionInput = z.infer<typeof evidenceDecisionSchema>;
export type ListEvidenceQuery = z.infer<typeof listEvidenceQuerySchema>;
export type CreateAssumptionInput = z.infer<typeof createAssumptionSchema>;
export type UpdateAssumptionInput = z.infer<typeof updateAssumptionSchema>;
export type ValidateAssumptionInput = z.infer<typeof validateAssumptionSchema>;
export type ListAssumptionsQuery = z.infer<typeof listAssumptionsQuerySchema>;
