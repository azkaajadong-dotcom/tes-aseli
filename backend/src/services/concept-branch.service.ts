import "server-only";
import type { User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { requireProjectPermission } from "@/lib/auth/authorization";
import { notFound, validationError } from "@/lib/errors/app-error";
import { translateIntegrityError } from "@/lib/errors/database";
import { findConceptById, insertConcept } from "@/repositories/concept.repository";
import {
  deleteBranchById,
  findBranchById,
  insertBranch,
  listBranchesForConcept,
} from "@/repositories/concept-branch.repository";
import type { CreateBranchInput } from "@/schemas/concept-branch.schema";
import type {
  BranchCreationResult,
  ConceptBranch,
} from "@/types/concept-branch";

/**
 * Concept branching service.
 *
 * Branch edges live in concept_branches (append-only). Creating a branch
 * either links an existing concept in the same project or creates a brand-new
 * child concept and links it. Existing concepts are never modified, so earlier
 * alternatives are always preserved.
 *
 * Graph integrity (same project, no self-loops, no duplicates, no cycles) is
 * enforced in the database by migration 0013 (recursive CTE + per-project
 * advisory transaction lock); this service adds friendly pre-checks and maps
 * trigger errors to safe 409/422 responses.
 */

export async function listConceptBranches(
  supabase: AppSupabaseClient,
  user: User,
  conceptId: string,
): Promise<{ outgoing: ConceptBranch[]; incoming: ConceptBranch[] }> {
  const concept = await findConceptById(supabase, conceptId);
  if (!concept) throw notFound("Concept");
  await requireProjectPermission(supabase, user, concept.projectId, "content:read");
  return listBranchesForConcept(supabase, conceptId);
}

export async function createConceptBranch(
  supabase: AppSupabaseClient,
  user: User,
  sourceConceptId: string,
  input: CreateBranchInput,
): Promise<BranchCreationResult> {
  const source = await findConceptById(supabase, sourceConceptId);
  if (!source) throw notFound("Concept");
  await requireProjectPermission(supabase, user, source.projectId, "content:write");

  let targetConceptId: string;
  let createdConcept = false;

  if (input.newConcept) {
    // A new child concept inherits the source concept's project and idea and
    // points at its parent. This is additive — no existing concept changes.
    try {
      const child = await insertConcept(supabase, {
        project_id: source.projectId,
        idea_id: source.ideaId,
        parent_concept_id: source.id,
        created_by: user.id,
        title: input.newConcept.title,
        description: input.newConcept.description,
        differences: input.newConcept.differences ?? null,
        benefits: input.newConcept.benefits ?? null,
        limitations: input.newConcept.limitations ?? null,
        next_steps: input.newConcept.nextSteps ?? null,
        status: "draft",
      });
      targetConceptId = child.id;
      createdConcept = true;
    } catch (error) {
      throw translateIntegrityError(error);
    }
  } else {
    targetConceptId = input.targetConceptId!;
    if (targetConceptId === sourceConceptId) {
      throw validationError([
        { path: "targetConceptId", message: "A concept cannot branch into itself" },
      ]);
    }
    const target = await findConceptById(supabase, targetConceptId);
    // RLS hides concepts in other projects; treat them as missing.
    if (!target || target.projectId !== source.projectId) {
      throw notFound("Target concept");
    }
  }

  try {
    const branch = await insertBranch(supabase, {
      project_id: source.projectId,
      source_concept_id: sourceConceptId,
      target_concept_id: targetConceptId,
      branch_reason: input.branchReason ?? null,
      created_by: user.id,
    });
    return { branch, targetConceptId, createdConcept };
  } catch (error) {
    // Maps duplicate edge (unique constraint) to 409, cycle to 409, etc.
    throw translateIntegrityError(error);
  }
}

/**
 * Delete a branch edge only. The child concept (and any deeper branch) is
 * preserved — historical concepts are never silently deleted.
 */
export async function deleteConceptBranch(
  supabase: AppSupabaseClient,
  user: User,
  sourceConceptId: string,
  branchId: string,
): Promise<void> {
  const source = await findConceptById(supabase, sourceConceptId);
  if (!source) throw notFound("Concept");
  await requireProjectPermission(supabase, user, source.projectId, "content:write");

  const branch = await findBranchById(supabase, branchId);
  if (!branch || branch.sourceConceptId !== sourceConceptId) {
    throw notFound("Branch");
  }

  const deleted = await deleteBranchById(supabase, branchId);
  if (!deleted) throw notFound("Branch");
}
