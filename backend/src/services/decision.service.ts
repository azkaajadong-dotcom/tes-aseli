import "server-only";
import type { User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { requireProjectPermission } from "@/lib/auth/authorization";
import { notFound } from "@/lib/errors/app-error";
import { translateIntegrityError } from "@/lib/errors/database";
import { findConceptById } from "@/repositories/concept.repository";
import {
  insertDecision,
  insertSelection,
  listDecisionsForConcept,
  listDecisionsForProject,
  listSelectionsForIdeas,
} from "@/repositories/decision.repository";
import type {
  CreateDecisionInput,
  CreateSelectionInput,
  ListDecisionsQuery,
} from "@/schemas/decision.schema";
import type {
  ConceptSelection,
  Decision,
  DecisionListResult,
} from "@/types/decision";

/**
 * Decision service.
 *
 * Decisions are append-only human records (migration 0013): the actor is
 * always the authenticated session user, rationale is required, and rows can
 * never be rewritten or deleted. Current concept status lives on the concept;
 * decisions are the historical record and never overwrite it.
 */

export async function createDecision(
  supabase: AppSupabaseClient,
  user: User,
  conceptId: string,
  input: CreateDecisionInput,
): Promise<Decision> {
  const concept = await findConceptById(supabase, conceptId);
  if (!concept) throw notFound("Concept");
  await requireProjectPermission(supabase, user, concept.projectId, "content:write");

  try {
    return await insertDecision(supabase, {
      project_id: concept.projectId,
      concept_id: concept.id,
      decided_by: user.id,
      title: input.title,
      rationale: input.rationale,
      outcome: input.outcome ?? null,
    });
  } catch (error) {
    throw translateIntegrityError(error);
  }
}

export async function listConceptDecisions(
  supabase: AppSupabaseClient,
  user: User,
  conceptId: string,
): Promise<Decision[]> {
  const concept = await findConceptById(supabase, conceptId);
  if (!concept) throw notFound("Concept");
  await requireProjectPermission(supabase, user, concept.projectId, "content:read");
  return listDecisionsForConcept(supabase, conceptId);
}

export async function listProjectDecisions(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  query: ListDecisionsQuery,
): Promise<DecisionListResult> {
  await requireProjectPermission(supabase, user, projectId, "content:read");
  return listDecisionsForProject(supabase, projectId, query);
}

/**
 * Record that a concept has been selected for further development.
 *
 * Appends a concept_selections row (the latest row per idea is the current
 * selection) and an accompanying decision record with outcome "selected".
 * Existing concepts and competing alternatives are untouched.
 */
export async function selectConcept(
  supabase: AppSupabaseClient,
  user: User,
  conceptId: string,
  input: CreateSelectionInput,
): Promise<{ selection: ConceptSelection; decision: Decision }> {
  const concept = await findConceptById(supabase, conceptId);
  if (!concept) throw notFound("Concept");
  if (!concept.ideaId) {
    throw notFound("Concept idea");
  }
  await requireProjectPermission(supabase, user, concept.projectId, "content:write");

  try {
    const selection = await insertSelection(supabase, {
      project_id: concept.projectId,
      idea_id: concept.ideaId,
      concept_id: concept.id,
      selected_by: user.id,
      reason: input.reason,
    });

    const decision = await insertDecision(supabase, {
      project_id: concept.projectId,
      concept_id: concept.id,
      decided_by: user.id,
      title: `Selected concept: ${concept.title}`,
      rationale: input.reason,
      outcome: "selected",
    });

    return { selection, decision };
  } catch (error) {
    throw translateIntegrityError(error);
  }
}

export async function getCurrentSelection(
  supabase: AppSupabaseClient,
  user: User,
  conceptId: string,
): Promise<ConceptSelection | null> {
  const concept = await findConceptById(supabase, conceptId);
  if (!concept) throw notFound("Concept");
  await requireProjectPermission(supabase, user, concept.projectId, "content:read");
  if (!concept.ideaId) return null;
  const selections = await listSelectionsForIdeas(supabase, [concept.ideaId]);
  return selections[0] ?? null;
}
