import "server-only";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { Tables, TablesUpdate, Json } from "@/types/database";
import type { AgeGroup, GuardianConsent, Profile } from "@/types/auth";
import { AppError } from "@/lib/errors/app-error";
import { databaseError, errorCodeOf } from "@/lib/errors/database";

const PROFILE_COLUMNS =
  "id, display_name, avatar_url, age_group, guardian_consent, created_at, updated_at" as const;

/**
 * Pre-migration-0042 column set. The age columns are added by migration 0042;
 * a deployment that runs before that migration is applied must keep working,
 * so the repository falls back to these columns when the new ones are missing.
 */
const LEGACY_PROFILE_COLUMNS =
  "id, display_name, avatar_url, created_at, updated_at" as const;

type ProfileRow = Pick<
  Tables<"profiles">,
  "id" | "display_name" | "avatar_url" | "created_at" | "updated_at"
> & {
  age_group?: Tables<"profiles">["age_group"];
  guardian_consent?: Tables<"profiles">["guardian_consent"];
};

/** Postgres `undefined_column` (select/list of a column the DB does not have). */
function isUndefinedColumn(error: unknown): boolean {
  return errorCodeOf(error) === "42703";
}

/** PostgREST `PGRST204`: update payload names a column missing from the cache. */
function isUnknownColumnInPayload(error: unknown): boolean {
  return errorCodeOf(error) === "PGRST204";
}

function ageStorageUnavailable(): AppError {
  return new AppError(
    "AUTH_UNAVAILABLE",
    "Saving your age group is not available right now. Please try again later.",
  );
}

function mapGuardianConsent(value: Json | null | undefined): GuardianConsent | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (
    typeof record.guardianName !== "string" ||
    typeof record.confirmedAt !== "string"
  ) {
    return null;
  }
  return { guardianName: record.guardianName, confirmedAt: record.confirmedAt };
}

/** Map a public.profiles row to the API-facing Profile shape. */
export function mapProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    ageGroup: (row.age_group as AgeGroup | null | undefined) ?? null,
    guardianConsent: mapGuardianConsent(row.guardian_consent),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function findProfileById(
  supabase: AppSupabaseClient,
  userId: string,
): Promise<Profile | null> {
  const primary = await supabase
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", userId)
    .maybeSingle();

  if (!primary.error) {
    return primary.data ? mapProfile(primary.data as unknown as ProfileRow) : null;
  }
  if (isUndefinedColumn(primary.error)) {
    // Migration 0042 not applied yet: read the legacy columns only.
    const legacy = await supabase
      .from("profiles")
      .select(LEGACY_PROFILE_COLUMNS)
      .eq("id", userId)
      .maybeSingle();
    if (legacy.error) throw databaseError("profiles.find_by_id", legacy.error);
    return legacy.data ? mapProfile(legacy.data as unknown as ProfileRow) : null;
  }
  throw databaseError("profiles.find_by_id", primary.error);
}

export async function updateProfileById(
  supabase: AppSupabaseClient,
  userId: string,
  patch: Pick<TablesUpdate<"profiles">, "display_name" | "avatar_url" | "age_group">,
): Promise<Profile | null> {
  const wantsAge = patch.age_group !== undefined;

  const primary = await supabase
    .from("profiles")
    .update(patch)
    .eq("id", userId)
    .select(PROFILE_COLUMNS)
    .maybeSingle();

  if (!primary.error) {
    return primary.data ? mapProfile(primary.data as unknown as ProfileRow) : null;
  }

  // The payload names age_group on a database without migration 0042.
  if (wantsAge && isUnknownColumnInPayload(primary.error)) {
    throw ageStorageUnavailable();
  }
  // The payload itself is fine, but the RETURNING column list (or the payload)
  // names age_group/guardian_consent on a database without migration 0042.
  const isColumnError =
    isUndefinedColumn(primary.error) || isUnknownColumnInPayload(primary.error);
  if (isColumnError) {
    if (wantsAge) throw ageStorageUnavailable();
    const legacy = await supabase
      .from("profiles")
      .update(patch)
      .eq("id", userId)
      .select(LEGACY_PROFILE_COLUMNS)
      .maybeSingle();
    if (legacy.error) throw databaseError("profiles.update", legacy.error);
    return legacy.data ? mapProfile(legacy.data as unknown as ProfileRow) : null;
  }
  throw databaseError("profiles.update", primary.error);
}
