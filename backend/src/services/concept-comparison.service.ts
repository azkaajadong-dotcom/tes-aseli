import "server-only";
import type { User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { requireProjectPermission } from "@/lib/auth/authorization";
import { notFound } from "@/lib/errors/app-error";
import { findConceptsByIds } from "@/repositories/concept.repository";
import type { CompareConceptsInput } from "@/schemas/decision.schema";
import type { Concept } from "@/types/concept";

/**
 * Concept comparison service.
 *
 * Returns actual stored concept fields in a deterministic order (the order of
 * the requested concept ids). No scores, rankings or evaluation data are
 * invented; evaluation data is not included until the evaluations phase.
 * Every requested concept must belong to the given project.
 */

export interface ConceptComparisonItem {
  id: string;
  title: string;
  description: string;
  differences: string | null;
  benefits: string | null;
  limitations: string | null;
  nextSteps: string | null;
  status: Concept["status"];
  parentConceptId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConceptComparisonResult {
  projectId: string;
  concepts: ConceptComparisonItem[];
}

export async function compareConcepts(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  input: CompareConceptsInput,
): Promise<ConceptComparisonResult> {
  await requireProjectPermission(supabase, user, projectId, "content:read");

  const found = await findConceptsByIds(supabase, input.conceptIds);
  const byId = new Map(found.map((c) => [c.id, c]));

  const items: ConceptComparisonItem[] = [];
  for (const id of input.conceptIds) {
    const concept = byId.get(id);
    // RLS hides other-project concepts; treat missing or cross-project ids as
    // not found so we never confirm existence outside the project.
    if (!concept || concept.projectId !== projectId) {
      throw notFound("Concept");
    }
    items.push({
      id: concept.id,
      title: concept.title,
      description: concept.description,
      differences: concept.differences,
      benefits: concept.benefits,
      limitations: concept.limitations,
      nextSteps: concept.nextSteps,
      status: concept.status,
      parentConceptId: concept.parentConceptId,
      createdAt: concept.createdAt,
      updatedAt: concept.updatedAt,
    });
  }

  return { projectId, concepts: items };
}
