import { AppError, conflict, isAppError, validationError } from "@/lib/errors/app-error";

/**
 * Convert an unexpected database/PostgREST error into an INTERNAL_ERROR whose
 * message is safe to return. The original error is kept only as the internal
 * cause (logged server-side, never serialized to clients).
 */
export function databaseError(operation: string, cause: unknown): AppError {
  return new AppError("INTERNAL_ERROR", "A database error occurred", {
    cause: { operation, cause },
  });
}

/** Extract a Postgres/PostgREST error code from an unknown error value. */
export function errorCodeOf(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

/**
 * Extract the underlying PostgREST error code from a raw error or from the
 * `{ operation, cause }` wrapper stored in an AppError's internal cause.
 */
export function postgrestCodeOf(error: unknown): string | undefined {
  if (isAppError(error)) {
    if (typeof error.cause === "object" && error.cause !== null) {
      return errorCodeOf((error.cause as { cause?: unknown }).cause);
    }
    return undefined;
  }
  return errorCodeOf(error);
}

/**
 * Translate known database integrity errors (from migration 0013 triggers and
 * unique constraints) into safe client-facing AppErrors. Unknown errors are
 * returned unchanged so callers surface them as INTERNAL_ERROR.
 */
const INTEGRITY_ERROR_MAP: Array<{
  pattern: RegExp;
  build: () => AppError;
}> = [
  { pattern: /would create a cycle/i, build: () => conflict("Branch would create a concept cycle") },
  { pattern: /cannot branch into itself/i, build: () => validationError([{ path: "targetConceptId", message: "A concept cannot branch into itself" }]) },
  { pattern: /branch concepts are not available in this project/i, build: () => validationError([{ path: "targetConceptId", message: "Branch concepts must belong to the same project" }]) },
  { pattern: /duplicate key value violates unique constraint "concept_branches_source_target_key"/i, build: () => conflict("This branch already exists") },
  { pattern: /parent concept is not available in this project/i, build: () => validationError([{ path: "parentConceptId", message: "Parent concept must belong to the same project" }]) },
  { pattern: /a concept cannot be its own parent/i, build: () => validationError([{ path: "parentConceptId", message: "A concept cannot be its own parent" }]) },
  { pattern: /concept hierarchy cannot contain a cycle/i, build: () => conflict("Parent relationship would create a cycle") },
  { pattern: /concept idea is not available in this project/i, build: () => validationError([{ path: "ideaId", message: "Idea must belong to the same project" }]) },
  { pattern: /decision concept is not available in this project/i, build: () => validationError([{ path: "conceptId", message: "Concept must belong to the same project" }]) },
  { pattern: /selected concept is not available for this idea/i, build: () => validationError([{ path: "conceptId", message: "Concept must belong to this idea" }]) },
  { pattern: /selection idea is not available in this project/i, build: () => validationError([{ path: "ideaId", message: "Idea must belong to the same project" }]) },
  { pattern: /concept has dependent history and cannot be deleted/i, build: () => conflict("Concept has dependent history and cannot be deleted; archive it instead") },
  { pattern: /idea has dependent history and cannot be deleted/i, build: () => conflict("Idea has dependent history and cannot be deleted; archive it instead") },
  { pattern: /concepts cannot be moved between projects/i, build: () => validationError([{ path: "projectId", message: "Concepts cannot be moved between projects" }]) },
  { pattern: /idea cannot be changed/i, build: () => validationError([{ path: "ideaId", message: "A concept cannot be moved to another idea" }]) },
  { pattern: /duplicate key value violates unique constraint "evaluation_criteria_project_name_key"/i, build: () => conflict("An evaluation criterion with this name already exists") },
  { pattern: /cannot unverify the last verified evidence of a verified_fact evaluation/i, build: () => conflict("This is the last verified evidence for a verified_fact evaluation; attach and verify another evidence record first") },
  { pattern: /cannot delete the last verified evidence of a verified_fact evaluation/i, build: () => conflict("This is the last verified evidence for a verified_fact evaluation; attach and verify another evidence record first") },
  { pattern: /verified_fact requires at least one verified evidence record/i, build: () => validationError([{ path: "dataClassification", message: "A verified_fact evaluation requires at least one verified evidence record" }]) },
  { pattern: /verified_fact evaluations must be created as user_provided or assumption/i, build: () => validationError([{ path: "dataClassification", message: "Record a verified_fact evaluation as user_provided or assumption first, attach and verify evidence, then reclassify" }]) },
  { pattern: /verified evidence requires a verifier/i, build: () => validationError([{ path: "verificationStatus", message: "Verified evidence requires a verifier" }]) },
  { pattern: /assumption validation requires a validator/i, build: () => validationError([{ path: "status", message: "Assumption validation requires a validator" }]) },
  { pattern: /content approval must be recorded through the approval workflow/i, build: () => validationError([{ path: "approvedBy", message: "Content approval must be recorded through the approval workflow" }]) },
  { pattern: /only AI-suggested content requires human approval/i, build: () => validationError([{ path: "entityId", message: "Only AI-suggested content requires human approval" }]) },
  { pattern: /content approval entity is not available in this project/i, build: () => validationError([{ path: "entityId", message: "Content approval entity is not available in this project" }]) },
  { pattern: /content approval reviewer must match the authenticated user/i, build: () => validationError([{ path: "reviewerId", message: "Content approval reviewer must be the authenticated user" }]) },
  { pattern: /content approvals are append-only/i, build: () => conflict("Content approval records are append-only") },
  { pattern: /AI evaluation predictions are immutable/i, build: () => conflict("AI evaluation predictions are immutable and never become verified facts") },
  { pattern: /evaluation suggestion runs are immutable/i, build: () => conflict("Evaluation suggestion runs are immutable") },
  { pattern: /content must start unapproved; use the approval workflow/i, build: () => validationError([{ path: "approvedBy", message: "Content must start unapproved and be approved through the approval workflow" }]) },
  { pattern: /concept provenance cannot be changed/i, build: () => validationError([{ path: "origin", message: "Concept provenance (origin, generation metadata) cannot be changed" }]) },
  { pattern: /extracted element provenance cannot be changed/i, build: () => validationError([{ path: "origin", message: "Extracted element provenance cannot be changed" }]) },
  { pattern: /content creator cannot be changed/i, build: () => validationError([{ path: "createdBy", message: "Content creator cannot be changed" }]) },
  { pattern: /reference origin cannot be changed/i, build: () => validationError([{ path: "origin", message: "Reference origin cannot be changed" }]) },
  { pattern: /reference approver must match the authenticated user/i, build: () => validationError([{ path: "approvedBy", message: "Reference approver must be the authenticated user" }]) },
  { pattern: /reference approval metadata requires approved status/i, build: () => validationError([{ path: "status", message: "Approval metadata is only allowed for an approved reference" }]) },
  // Decision provenance (migration 0040).
  { pattern: /references must start unapproved/i, build: () => validationError([{ path: "status", message: "References must start unapproved; approve through the decision endpoint" }]) },
  { pattern: /evidence must start unverified/i, build: () => validationError([{ path: "verificationStatus", message: "Evidence must start unverified; verify through the evidence decision workflow" }]) },
  { pattern: /assumptions must start unverified/i, build: () => validationError([{ path: "status", message: "Assumptions must start unverified; validate through the validation workflow" }]) },
  { pattern: /reference approver cannot be reassigned/i, build: () => validationError([{ path: "approvedBy", message: "A recorded reference approver cannot be reassigned; reject first to record a new decision" }]) },
  { pattern: /evidence verifier cannot be reassigned/i, build: () => validationError([{ path: "verifiedBy", message: "A recorded evidence verifier cannot be reassigned; reset first to record a new decision" }]) },
  { pattern: /assumption validator cannot be reassigned/i, build: () => validationError([{ path: "validatedBy", message: "A recorded assumption validator cannot be reassigned; reset first to record a new decision" }]) },
  // Age declaration persistence (migration 0042): recorded values are immutable.
  { pattern: /age_group cannot be changed once recorded/i, build: () => conflict("Age group cannot be changed once recorded") },
  { pattern: /guardian_consent cannot be changed once recorded/i, build: () => conflict("Guardian consent cannot be changed once recorded") },
  { pattern: /reference approval must be recorded through the decision workflow/i, build: () => validationError([{ path: "approvedBy", message: "Reference approval must be recorded through the decision endpoint" }]) },
  { pattern: /evidence verification must be recorded through the evidence decision workflow/i, build: () => validationError([{ path: "verificationStatus", message: "Evidence verification must be recorded through the evidence decision endpoint" }]) },
  { pattern: /assumption validation must be recorded through the validation workflow/i, build: () => validationError([{ path: "status", message: "Assumption validation must be recorded through the validation endpoint" }]) },
  { pattern: /reference approval can only be invalidated by editing its content/i, build: () => validationError([{ path: "status", message: "Reference approval can only be invalidated by editing its content or recording a decision" }]) },
  { pattern: /assumption origin cannot be changed/i, build: () => validationError([{ path: "origin", message: "Assumption origin cannot be changed" }]) },
  { pattern: /reference source suggestion cannot be changed/i, build: () => validationError([{ path: "sourceSuggestionId", message: "Reference source suggestion cannot be changed" }]) },
  { pattern: /human references must not link an AI suggestion/i, build: () => validationError([{ path: "sourceSuggestionId", message: "Human references must not link an AI suggestion" }]) },
  { pattern: /human concepts must not carry AI generation metadata/i, build: () => validationError([{ path: "origin", message: "Human concepts must not carry AI generation metadata" }]) },
  { pattern: /human extracted elements must not carry AI extraction metadata/i, build: () => validationError([{ path: "origin", message: "Human extracted elements must not carry AI extraction metadata" }]) },
  { pattern: /manual blueprints must not carry AI generation metadata/i, build: () => validationError([{ path: "generationType", message: "Manual blueprints must not carry AI generation metadata" }]) },
  { pattern: /only AI prediction evaluations may carry a source model/i, build: () => validationError([{ path: "sourceModel", message: "Only AI prediction evaluations may carry a source model" }]) },
  { pattern: /record creation timestamp cannot be changed/i, build: () => validationError([{ path: "createdAt", message: "Record creation timestamps are server-assigned and cannot be changed" }]) },
  { pattern: /decision timestamp cannot be changed/i, build: () => validationError([{ path: "decidedAt", message: "Decision timestamps are server-assigned and cannot be changed" }]) },
  { pattern: /blueprint generation timestamp cannot be changed/i, build: () => validationError([{ path: "sourceGeneratedAt", message: "Blueprint generation timestamps are server-assigned and cannot be changed" }]) },
  { pattern: /invalid concept generation input source/i, build: () => validationError([{ path: "inputSources", message: "Concept generation input references an invalid or unapproved source" }]) },
  { pattern: /concept generation input version does not match/i, build: () => validationError([{ path: "inputSources", message: "Concept generation input version does not match the persisted version" }]) },
  { pattern: /reference creator must match the authenticated user/i, build: () => validationError([{ path: "createdBy", message: "Reference creator must be the authenticated user" }]) },
  { pattern: /reference creator cannot be changed/i, build: () => validationError([{ path: "createdBy", message: "Reference creator cannot be changed" }]) },
  { pattern: /idea creator must match the authenticated user/i, build: () => validationError([{ path: "createdBy", message: "Idea creator must be the authenticated user" }]) },
  { pattern: /idea creator cannot be changed/i, build: () => validationError([{ path: "createdBy", message: "Idea creator cannot be changed" }]) },
  { pattern: /idea current version is managed by content versioning/i, build: () => validationError([{ path: "currentVersion", message: "Idea current version is managed by content versioning" }]) },
  { pattern: /idea analysis columns are managed by the analysis pipeline/i, build: () => validationError([{ path: "analysis", message: "Idea analysis columns are managed by the analysis pipeline" }]) },
  { pattern: /evaluation criterion creator must match the authenticated user/i, build: () => validationError([{ path: "createdBy", message: "Evaluation criterion creator must be the authenticated user" }]) },
  { pattern: /evaluation criterion creator cannot be changed/i, build: () => validationError([{ path: "createdBy", message: "Evaluation criterion creator cannot be changed" }]) },
  { pattern: /evaluation creator must match the authenticated user/i, build: () => validationError([{ path: "createdBy", message: "Evaluation creator must be the authenticated user" }]) },
  { pattern: /evaluation creator cannot be changed/i, build: () => validationError([{ path: "createdBy", message: "Evaluation creator cannot be changed" }]) },
  { pattern: /evidence collector must match the authenticated user/i, build: () => validationError([{ path: "collectedBy", message: "Evidence collector must be the authenticated user" }]) },
  { pattern: /evidence collector cannot be changed/i, build: () => validationError([{ path: "collectedBy", message: "Evidence collector cannot be changed" }]) },
  { pattern: /assumption creator must match the authenticated user/i, build: () => validationError([{ path: "createdBy", message: "Assumption creator must be the authenticated user" }]) },
  { pattern: /assumption creator cannot be changed/i, build: () => validationError([{ path: "createdBy", message: "Assumption creator cannot be changed" }]) },
  { pattern: /blueprint creator must match the authenticated user/i, build: () => validationError([{ path: "createdBy", message: "Blueprint creator must be the authenticated user" }]) },
  { pattern: /blueprint creator cannot be changed/i, build: () => validationError([{ path: "createdBy", message: "Blueprint creator cannot be changed" }]) },
  { pattern: /decision actor must match the authenticated user/i, build: () => validationError([{ path: "decidedBy", message: "Decision actor must be the authenticated user" }]) },
  { pattern: /decision actor cannot be changed/i, build: () => validationError([{ path: "decidedBy", message: "Decision actor cannot be changed" }]) },
  // Membership management rules (migration 0037).
  { pattern: /only project owners and admins can manage members/i, build: () => new AppError("FORBIDDEN", "Only project owners and admins can manage members") },
  { pattern: /you cannot change your own membership role/i, build: () => new AppError("FORBIDDEN", "You cannot change your own membership role") },
  { pattern: /cannot manage a member with an equal or higher role/i, build: () => new AppError("FORBIDDEN", "You cannot manage a member with an equal or higher role") },
  { pattern: /you cannot assign this role|the owner role cannot be assigned/i, build: () => new AppError("FORBIDDEN", "You cannot assign this role") },
  { pattern: /you cannot add yourself as a project member/i, build: () => new AppError("FORBIDDEN", "You cannot add yourself as a project member") },
  { pattern: /membership inviter must match the authenticated user/i, build: () => validationError([{ path: "invitedBy", message: "Membership inviter must be the authenticated user" }]) },
  { pattern: /membership identity cannot be changed/i, build: () => validationError([{ path: "userId", message: "Membership identity cannot be changed" }]) },
  { pattern: /membership inviter cannot be changed/i, build: () => validationError([{ path: "invitedBy", message: "Membership inviter cannot be changed" }]) },
];

function errorMessageOf(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "message" in error) {
    const message = (error as { message?: unknown }).message;
    return typeof message === "string" ? message : undefined;
  }
  return undefined;
}

export function translateIntegrityError(error: unknown): unknown {
  const raw = isAppError(error)
    ? (error.cause as { cause?: unknown } | undefined)?.cause
    : error;
  const message = errorMessageOf(raw);
  if (!message) return error;
  for (const entry of INTEGRITY_ERROR_MAP) {
    if (entry.pattern.test(message)) return entry.build();
  }
  return error;
}
