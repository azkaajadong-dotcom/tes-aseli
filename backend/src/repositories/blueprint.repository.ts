import "server-only";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { Tables, Json } from "@/types/database";
import { databaseError } from "@/lib/errors/database";
import { executePagedQuery } from "@/lib/api/paged-query";

import type { Blueprint, BlueprintContent, BlueprintListResult } from "@/types/blueprint";

/**
 * Repository for Phase 7 — innovation blueprints.
 *
 * Blueprints are immutable, versioned snapshots of actual project records.
 * The version is assigned atomically by the database trigger on insert
 * (per-project advisory lock); reads are RLS-scoped to project members.
 * Snapshot source rows are loaded with the caller's RLS client so no
 * cross-project data can enter a blueprint.
 */

const BLUEPRINT_COLUMNS =
  "id, project_id, idea_id, concept_id, source_blueprint_id, title, version, generation_type, content, generation_model, generation_prompt_version, request_group_id, corrected, snapshot_hash, source_generated_at, created_by, created_at, updated_at" as const;

function mapBlueprint(row: Tables<"blueprints">): Blueprint {
  return {
    id: row.id,
    projectId: row.project_id,
    ideaId: row.idea_id,
    conceptId: row.concept_id,
    sourceBlueprintId: row.source_blueprint_id,
    title: row.title,
    version: row.version,
    generationType: row.generation_type,
    content: row.content as unknown as BlueprintContent,
    generationModel: row.generation_model,
    generationPromptVersion: row.generation_prompt_version,
    requestGroupId: row.request_group_id,
    corrected: row.corrected,
    snapshotHash: row.snapshot_hash,
    sourceGeneratedAt: row.source_generated_at,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface InsertBlueprintInput {
  project_id: string;
  idea_id: string | null;
  concept_id: string | null;
  source_blueprint_id: string | null;
  title: string;
  generation_type: "ai" | "manual";
  content: BlueprintContent;
  generation_model: string | null;
  generation_prompt_version: string | null;
  request_group_id: string | null;
  corrected: boolean;
  snapshot_hash: string;
  created_by: string;
}

export async function insertBlueprint(
  supabase: AppSupabaseClient,
  input: InsertBlueprintInput,
): Promise<Blueprint> {
  const { data, error } = await supabase
    .from("blueprints")
    .insert({
      ...input,
      content: input.content as unknown as NonNullable<Json>,
    })
    .select(BLUEPRINT_COLUMNS)
    .single();
  if (error) throw databaseError("blueprints.insert", error);
  return mapBlueprint(data);
}

export async function findBlueprintById(
  supabase: AppSupabaseClient,
  blueprintId: string,
): Promise<Blueprint | null> {
  const { data, error } = await supabase
    .from("blueprints")
    .select(BLUEPRINT_COLUMNS)
    .eq("id", blueprintId)
    .maybeSingle();
  if (error) throw databaseError("blueprints.find", error);
  return data ? mapBlueprint(data) : null;
}

export async function listBlueprintsForProject(
  supabase: AppSupabaseClient,
  projectId: string,
  query: { page: number; pageSize: number; order: "asc" | "desc"; ideaId?: string; conceptId?: string },
): Promise<BlueprintListResult> {
  let request = supabase
    .from("blueprints")
    .select(BLUEPRINT_COLUMNS, { count: "exact" })
    .eq("project_id", projectId);
  if (query.ideaId) request = request.eq("idea_id", query.ideaId);
  if (query.conceptId) request = request.eq("concept_id", query.conceptId);

  const { rows, total } = await executePagedQuery<Tables<"blueprints">>(
    request.order("version", { ascending: query.order === "asc" }),
    query.page,
    query.pageSize,
    "blueprints.list",
  );
  return { blueprints: rows.map(mapBlueprint), total };
}

/**
 * Load the raw rows used to assemble a blueprint snapshot. Everything is
 * RLS-scoped to the caller (project members only). The caller picks the
 * optional idea/concept focus.
 */
export interface BlueprintSourceRows {
  project: Pick<Tables<"projects">, "id" | "name" | "description" | "status"> | null;
  ideas: Array<
    Pick<
      Tables<"ideas">,
      | "id"
      | "title"
      | "raw_idea"
      | "problem_description"
      | "target_users"
      | "status"
      | "current_version"
      | "created_at"
      | "updated_at"
    >
  >;
  ideaVersions: Array<
    Pick<
      Tables<"idea_versions">,
      "id" | "idea_id" | "version_number" | "title" | "change_summary" | "created_at"
    >
  >;
  analyses: Array<
    Pick<
      Tables<"idea_analyses">,
      | "id"
      | "idea_id"
      | "idea_version_id"
      | "analysis_type"
      | "review_status"
      | "prompt_id"
      | "prompt_version"
      | "output"
      | "created_at"
    >
  >;
  references: Array<
    Pick<
      Tables<"references">,
      | "id"
      | "title"
      | "source_type"
      | "source_url"
      | "author"
      | "publication"
      | "status"
      | "origin"
      | "idea_id"
    >
  >;
  extractedElements: Array<
    Pick<
      Tables<"extracted_elements">,
      "id" | "reference_id" | "label" | "element_type" | "content" | "origin" | "extraction_run_id"
    >
  >;
  concepts: Array<
    Pick<
      Tables<"concepts">,
      | "id"
      | "idea_id"
      | "title"
      | "description"
      | "status"
      | "origin"
      | "generation_run_id"
      | "created_at"
      | "updated_at"
    >
  >;
  selections: Array<
    Pick<Tables<"concept_selections">, "id" | "idea_id" | "concept_id" | "selected_by" | "reason" | "created_at">
  >;
  decisions: Array<
    Pick<
      Tables<"decisions">,
      "id" | "concept_id" | "title" | "rationale" | "outcome" | "decided_by" | "decided_at"
    >
  >;
  evaluations: Array<
    Pick<
      Tables<"evaluations">,
      | "id"
      | "concept_id"
      | "idea_id"
      | "evaluation_type"
      | "data_classification"
      | "validation_outcome"
      | "title"
      | "score"
      | "source_model"
      | "created_at"
    >
  >;
  evidence: Array<
    Pick<
      Tables<"evidence_records">,
      | "id"
      | "evaluation_id"
      | "concept_id"
      | "evidence_type"
      | "stance"
      | "verification_status"
      | "title"
      | "provenance"
      | "collected_at"
    >
  >;
  assumptions: Array<
    Pick<
      Tables<"assumptions">,
      "id" | "statement" | "status" | "validation_rationale" | "origin" | "idea_id" | "concept_id"
    >
  >;
  lineageNodes: Array<
    Pick<
      Tables<"lineage_nodes">,
      "id" | "node_type" | "label" | "origin" | "approval_status" | "ref_table" | "ref_id"
    >
  >;
  lineageEdges: Array<
    Pick<Tables<"lineage_edges">, "id" | "source_node_id" | "target_node_id" | "edge_type" | "origin" | "approval_status">
  >;
}

export async function loadBlueprintSourceRows(
  supabase: AppSupabaseClient,
  projectId: string,
  focus: { ideaId?: string | null },
): Promise<BlueprintSourceRows> {
  const projectRes = await supabase
    .from("projects")
    .select("id, name, description, status")
    .eq("id", projectId)
    .maybeSingle();
  if (projectRes.error) throw databaseError("blueprints.snapshot.project", projectRes.error);

  const ideasRes = await supabase
    .from("ideas")
    .select("id, title, raw_idea, problem_description, target_users, status, current_version, created_at, updated_at")
    .eq("project_id", projectId)
    .order("updated_at", { ascending: false })
    .limit(50);
  if (ideasRes.error) throw databaseError("blueprints.snapshot.ideas", ideasRes.error);

  const ideas = (ideasRes.data ?? []) as BlueprintSourceRows["ideas"];
  const ideaIds = ideas.map((i) => i.id);
  const filteredIdeaIds = focus.ideaId ? ideaIds.filter((id) => id === focus.ideaId) : ideaIds;

  const [
    versionsRes,
    analysesRes,
    refsRes,
    conceptsRes,
    selectionsRes,
  ] = await Promise.all([
    filteredIdeaIds.length > 0
      ? supabase
          .from("idea_versions")
          .select("id, idea_id, version_number, title, change_summary, created_at")
          .in("idea_id", filteredIdeaIds)
          .order("created_at", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    filteredIdeaIds.length > 0
      ? supabase
          .from("idea_analyses")
          .select("id, idea_id, idea_version_id, analysis_type, review_status, prompt_id, prompt_version, output, created_at")
          .in("idea_id", filteredIdeaIds)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from("references")
      .select("id, title, source_type, source_url, author, publication, status, origin, idea_id")
      .eq("project_id", projectId)
      .order("created_at", { ascending: true })
      .limit(100),
    supabase
      .from("concepts")
      .select("id, idea_id, title, description, status, origin, generation_run_id, created_at, updated_at")
      .eq("project_id", projectId)
      .order("created_at", { ascending: true })
      .limit(100),
    filteredIdeaIds.length > 0
      ? supabase
          .from("concept_selections")
          .select("id, idea_id, concept_id, selected_by, reason, created_at")
          .in("idea_id", filteredIdeaIds)
          .order("created_at", { ascending: false })
          .limit(50)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (versionsRes.error) throw databaseError("blueprints.snapshot.versions", versionsRes.error);
  if (analysesRes.error) throw databaseError("blueprints.snapshot.analyses", analysesRes.error);
  if (refsRes.error) throw databaseError("blueprints.snapshot.references", refsRes.error);
  if (conceptsRes.error) throw databaseError("blueprints.snapshot.concepts", conceptsRes.error);
  if (selectionsRes.error) throw databaseError("blueprints.snapshot.selections", selectionsRes.error);

  const references = (refsRes.data ?? []) as BlueprintSourceRows["references"];
  const concepts = (conceptsRes.data ?? []) as BlueprintSourceRows["concepts"];

  const refIds = references.map((r) => r.id);

  const [elementsRes, decisionsRes, evaluationsRes, evidenceRes, assumptionsRes, nodesRes, edgesRes] =
    await Promise.all([
      refIds.length > 0
        ? supabase
            .from("extracted_elements")
            .select("id, reference_id, label, element_type, content, origin, extraction_run_id")
            .in("reference_id", refIds)
            .order("created_at", { ascending: true })
            .limit(200)
        : Promise.resolve({ data: [], error: null }),
      supabase
        .from("decisions")
        .select("id, concept_id, title, rationale, outcome, decided_by, decided_at")
        .eq("project_id", projectId)
        .order("decided_at", { ascending: true })
        .limit(100),
      supabase
        .from("evaluations")
        .select("id, concept_id, idea_id, evaluation_type, data_classification, validation_outcome, title, score, source_model, created_at")
        .eq("project_id", projectId)
        .order("created_at", { ascending: true })
        .limit(200),
      supabase
        .from("evidence_records")
        .select("id, evaluation_id, concept_id, evidence_type, stance, verification_status, title, provenance, collected_at")
        .eq("project_id", projectId)
        .order("collected_at", { ascending: true })
        .limit(200),
      supabase
        .from("assumptions")
        .select("id, statement, status, validation_rationale, origin, idea_id, concept_id")
        .eq("project_id", projectId)
        .order("created_at", { ascending: true })
        .limit(100),
      supabase
        .from("lineage_nodes")
        .select("id, node_type, label, origin, approval_status, ref_table, ref_id")
        .eq("project_id", projectId)
        .order("created_at", { ascending: true })
        .limit(200),
      supabase
        .from("lineage_edges")
        .select("id, source_node_id, target_node_id, edge_type, origin, approval_status")
        .eq("project_id", projectId)
        .order("created_at", { ascending: true })
        .limit(300),
    ]);
  if (elementsRes.error) throw databaseError("blueprints.snapshot.elements", elementsRes.error);
  if (decisionsRes.error) throw databaseError("blueprints.snapshot.decisions", decisionsRes.error);
  if (evaluationsRes.error) throw databaseError("blueprints.snapshot.evaluations", evaluationsRes.error);
  if (evidenceRes.error) throw databaseError("blueprints.snapshot.evidence", evidenceRes.error);
  if (assumptionsRes.error) throw databaseError("blueprints.snapshot.assumptions", assumptionsRes.error);
  if (nodesRes.error) throw databaseError("blueprints.snapshot.lineage_nodes", nodesRes.error);
  if (edgesRes.error) throw databaseError("blueprints.snapshot.lineage_edges", edgesRes.error);

  return {
    project: (projectRes.data ?? null) as BlueprintSourceRows["project"],
    ideas,
    ideaVersions: (versionsRes.data ?? []) as BlueprintSourceRows["ideaVersions"],
    analyses: (analysesRes.data ?? []) as BlueprintSourceRows["analyses"],
    references,
    extractedElements: (elementsRes.data ?? []) as BlueprintSourceRows["extractedElements"],
    concepts,
    selections: (selectionsRes.data ?? []) as BlueprintSourceRows["selections"],
    decisions: (decisionsRes.data ?? []) as BlueprintSourceRows["decisions"],
    evaluations: (evaluationsRes.data ?? []) as BlueprintSourceRows["evaluations"],
    evidence: (evidenceRes.data ?? []) as BlueprintSourceRows["evidence"],
    assumptions: (assumptionsRes.data ?? []) as BlueprintSourceRows["assumptions"],
    lineageNodes: (nodesRes.data ?? []) as BlueprintSourceRows["lineageNodes"],
    lineageEdges: (edgesRes.data ?? []) as BlueprintSourceRows["lineageEdges"],
  };
}
