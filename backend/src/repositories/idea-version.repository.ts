import "server-only";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { Tables } from "@/types/database";
import type { IdeaVersion } from "@/types/idea";
import { databaseError } from "@/lib/errors/database";

/**
 * Read-only repository for idea_versions.
 *
 * Versions are written exclusively by the database triggers
 * (snapshot_idea_version_on_insert / snapshot_idea_version_on_update); there
 * are deliberately no insert/update/delete functions here. Migration 0012
 * additionally enforces immutability with a trigger.
 */

const VERSION_COLUMNS =
  "id, idea_id, version_number, title, raw_idea, problem_description, target_users, change_summary, created_by, created_at" as const;

function mapVersion(row: Tables<"idea_versions">): IdeaVersion {
  return {
    id: row.id,
    ideaId: row.idea_id,
    versionNumber: row.version_number,
    title: row.title,
    rawIdea: row.raw_idea,
    problemDescription: row.problem_description,
    targetUsers: row.target_users,
    changeSummary: row.change_summary,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

export async function listIdeaVersions(
  supabase: AppSupabaseClient,
  ideaId: string,
): Promise<IdeaVersion[]> {
  const { data, error } = await supabase
    .from("idea_versions")
    .select(VERSION_COLUMNS)
    .eq("idea_id", ideaId)
    .order("version_number", { ascending: false });

  if (error) throw databaseError("idea_versions.list", error);
  return (data ?? []).map(mapVersion);
}

export async function findIdeaVersion(
  supabase: AppSupabaseClient,
  ideaId: string,
  versionId: string,
): Promise<IdeaVersion | null> {
  const { data, error } = await supabase
    .from("idea_versions")
    .select(VERSION_COLUMNS)
    .eq("idea_id", ideaId)
    .eq("id", versionId)
    .maybeSingle();

  if (error) throw databaseError("idea_versions.find", error);
  return data ? mapVersion(data) : null;
}

export async function findIdeaVersionByNumber(
  supabase: AppSupabaseClient,
  ideaId: string,
  versionNumber: number,
): Promise<IdeaVersion | null> {
  const { data, error } = await supabase
    .from("idea_versions")
    .select(VERSION_COLUMNS)
    .eq("idea_id", ideaId)
    .eq("version_number", versionNumber)
    .maybeSingle();

  if (error) throw databaseError("idea_versions.find_by_number", error);
  return data ? mapVersion(data) : null;
}
