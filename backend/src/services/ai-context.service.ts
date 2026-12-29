import "server-only";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { requireProjectPermission } from "@/lib/auth/authorization";
import { notFound } from "@/lib/errors/app-error";
import { getAiLimits } from "@/lib/nexrouter/config";
import type { User } from "@supabase/supabase-js";
import type { Tables } from "@/types/database";
import { databaseError } from "@/lib/errors/database";

/**
 * Context preparation layer.
 *
 * Builds a bounded, source-identified, RLS-scoped project context for AI
 * prompts. Rules:
 * - Authorization is checked first; all reads use the caller's RLS client, so
 *   cross-project data can never be retrieved.
 * - Only the fields needed are selected.
 * - Total context size is capped (AI_CONTEXT_MAX_CHARS); overflow is truncated
 *   deterministically with a marker.
 * - Each item carries its source id so the model can cite it and outputs can
 *   be traced back to stored records.
 * - Stored content is factual data; it is returned in a clearly delimited
 *   structure for the caller to wrap as untrusted data.
 */

export interface ContextSection {
  sourceType: string;
  items: Array<{ id: string; [key: string]: unknown }>;
}

export interface PreparedContext {
  projectId: string;
  text: string;
  truncated: boolean;
  included: Record<string, number>;
  /**
   * Authorized source keys ("<sourceType>:<id>") for the items actually
   * included in the context. Used to validate assistant citations against the
   * exact authorized context supplied to the model.
   */
  authorizedSourceKeys: string[];
}

export interface PrepareContextOptions {
  ideaId?: string | null;
  maxChars?: number;
}

export async function prepareProjectContext(
  supabase: AppSupabaseClient,
  user: User,
  projectId: string,
  options: PrepareContextOptions = {},
): Promise<PreparedContext> {
  await requireProjectPermission(supabase, user, projectId, "content:read");

  const limits = getAiLimits();
  const maxChars = Math.min(options.maxChars ?? limits.contextMaxChars, limits.contextMaxChars);

  const [projectRes, ideasRes, conceptsRes, decisionsRes, referencesRes, elementsRes] = await Promise.all([
    supabase
      .from("projects")
      .select("id, name, description, status")
      .eq("id", projectId)
      .maybeSingle(),
    options.ideaId
      ? supabase
          .from("ideas")
          .select("id, title, raw_idea, problem_description, target_users, status, current_version")
          .eq("project_id", projectId)
          .eq("id", options.ideaId)
          .limit(1)
      : supabase
          .from("ideas")
          .select("id, title, raw_idea, problem_description, target_users, status, current_version")
          .eq("project_id", projectId)
          .order("updated_at", { ascending: false })
          .limit(10),
    supabase
      .from("concepts")
      .select("id, idea_id, title, description, benefits, limitations, status")
      .eq("project_id", projectId)
      .order("updated_at", { ascending: false })
      .limit(15),
    supabase
      .from("decisions")
      .select("id, concept_id, title, rationale, outcome, decided_at")
      .eq("project_id", projectId)
      .order("decided_at", { ascending: false })
      .limit(15),
    supabase
      .from("references")
      .select("id, title, source_type, source_url, author, publication, summary, status")
      .eq("project_id", projectId)
      .order("updated_at", { ascending: false })
      .limit(15),
    supabase
      .from("extracted_elements")
      .select("id, reference_id, label, element_type, content, rationale")
      .eq("project_id", projectId)
      .order("updated_at", { ascending: false })
      .limit(20),
  ]);

  if (projectRes.error) throw databaseError("context.project", projectRes.error);
  if (!projectRes.data) throw notFound("Project");
  if (ideasRes.error) throw databaseError("context.ideas", ideasRes.error);
  if (conceptsRes.error) throw databaseError("context.concepts", conceptsRes.error);
  if (decisionsRes.error) throw databaseError("context.decisions", decisionsRes.error);
  if (referencesRes.error) throw databaseError("context.references", referencesRes.error);
  if (elementsRes.error) throw databaseError("context.elements", elementsRes.error);

  const project = projectRes.data as Pick<Tables<"projects">, "id" | "name" | "description" | "status">;
  const ideas = (ideasRes.data ?? []) as Array<Pick<Tables<"ideas">, "id" | "title" | "raw_idea" | "problem_description" | "target_users" | "status" | "current_version">>;
  const concepts = (conceptsRes.data ?? []) as Array<Pick<Tables<"concepts">, "id" | "idea_id" | "title" | "description" | "benefits" | "limitations" | "status">>;
  const decisions = (decisionsRes.data ?? []) as Array<Pick<Tables<"decisions">, "id" | "concept_id" | "title" | "rationale" | "outcome" | "decided_at">>;
  const references = (referencesRes.data ?? []) as Array<Pick<Tables<"references">, "id" | "title" | "source_type" | "source_url" | "author" | "publication" | "summary" | "status">>;
  const elements = (elementsRes.data ?? []) as Array<Pick<Tables<"extracted_elements">, "id" | "reference_id" | "label" | "element_type" | "content" | "rationale">>;

  const sections: ContextSection[] = [
    {
      sourceType: "project",
      items: [{ id: project.id, name: project.name, description: project.description, status: project.status }],
    },
    {
      sourceType: "idea",
      items: ideas.map((i) => ({
        id: i.id,
        title: i.title,
        rawIdea: i.raw_idea,
        problemDescription: i.problem_description,
        targetUsers: i.target_users,
        status: i.status,
        currentVersion: i.current_version,
      })),
    },
    {
      sourceType: "concept",
      items: concepts.map((c) => ({
        id: c.id,
        ideaId: c.idea_id,
        title: c.title,
        description: c.description,
        benefits: c.benefits,
        limitations: c.limitations,
        status: c.status,
      })),
    },
    {
      sourceType: "decision",
      items: decisions.map((d) => ({
        id: d.id,
        conceptId: d.concept_id,
        title: d.title,
        rationale: d.rationale,
        outcome: d.outcome,
        decidedAt: d.decided_at,
      })),
    },
    {
      sourceType: "reference",
      items: references.map((r) => ({
        id: r.id,
        title: r.title,
        // Keep the section's sourceType ("reference") for citation matching;
        // the reference's own source_type is exposed under a distinct field.
        referenceSourceType: r.source_type,
        sourceUrl: r.source_url,
        author: r.author,
        publication: r.publication,
        summary: r.summary,
        status: r.status,
      })),
    },
    {
      sourceType: "extracted_element",
      items: elements.map((e) => ({
        id: e.id,
        referenceId: e.reference_id,
        label: e.label,
        elementType: e.element_type,
        content: e.content,
        rationale: e.rationale,
      })),
    },
  ];

  const included: Record<string, number> = {};
  const authorizedSourceKeys: string[] = [];
  let text = "";
  let truncated = false;

  for (const section of sections) {
    let count = 0;
    for (const item of section.items) {
      const block = JSON.stringify({ sourceType: section.sourceType, ...item });
      if (text.length + block.length + 1 > maxChars) {
        truncated = true;
        break;
      }
      text += (text ? "\n" : "") + block;
      authorizedSourceKeys.push(`${section.sourceType}:${item.id}`);
      count += 1;
    }
    included[section.sourceType] = count;
    if (truncated) break;
  }

  return { projectId, text, truncated, included, authorizedSourceKeys };
}
