import { describe, expect, it, vi } from "vitest";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { findProfileById, updateProfileById } from "@/repositories/profile.repository";

/**
 * The profile repository must keep working on a database where migration 0042
 * (profiles.age_group / guardian_consent) has not been applied yet: the
 * backend may be deployed before the migration. Selecting the new columns
 * fails with 42703 (undefined_column) and an update payload containing
 * age_group fails with PGRST204; the repository retries with the legacy
 * columns and refuses age-group saves with a clean AUTH_UNAVAILABLE.
 */

interface Call {
  op: "select" | "update";
  columns?: string;
  patch?: Record<string, unknown>;
}

function fakeClient(behaviour: {
  hasAgeColumns: boolean;
  row?: Record<string, unknown>;
}): { client: AppSupabaseClient; calls: Call[] } {
  const calls: Call[] = [];
  const baseRow = {
    id: "user-1",
    display_name: "User",
    avatar_url: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...(behaviour.hasAgeColumns ? { age_group: "18-plus", guardian_consent: null } : {}),
    ...behaviour.row,
  };

  function result(
    op: "select" | "update",
    patch: Record<string, unknown> | undefined,
    columns: string | undefined,
  ) {
    if (op === "update" && patch && "age_group" in patch && !behaviour.hasAgeColumns) {
      return {
        data: null,
        error: {
          code: "PGRST204",
          message: "Could not find the 'age_group' column of 'profiles' in the schema cache",
        },
      };
    }
    const askedForAge = (columns ?? "").includes("age_group");
    if (askedForAge && !behaviour.hasAgeColumns) {
      return {
        data: null,
        error: { code: "42703", message: "column profiles.age_group does not exist" },
      };
    }
    return { data: baseRow, error: null };
  }

  function query(op: "select" | "update", patch?: Record<string, unknown>, columns?: string) {
    calls.push({ op, columns, patch });
    // select path:  .select(cols).eq().maybeSingle()
    // update path:  .update(patch).eq().select(cols).maybeSingle()
    const last = calls[calls.length - 1]!;
    const afterEq = {
      maybeSingle: async () => result(op, patch, columns),
      select: (nextColumns: string) => {
        last.columns = nextColumns;
        return { maybeSingle: async () => result(op, patch, nextColumns) };
      },
    };
    const chain = {
      eq: () => afterEq,
      select: (nextColumns: string) => {
        last.columns = nextColumns;
        return { eq: () => afterEq };
      },
    };
    return chain;
  }

  const client = {
    from: () => ({
      select: (columns: string) => query("select", undefined, columns),
      update: (patch: Record<string, unknown>) => query("update", patch),
    }),
  } as unknown as AppSupabaseClient;
  return { client, calls };
}

describe("profile repository schema tolerance (pre-migration-0042)", () => {
  it("reads the legacy columns when the age columns do not exist yet", async () => {
    const { client, calls } = fakeClient({ hasAgeColumns: false });
    const profile = await findProfileById(client, "user-1");
    expect(profile).toMatchObject({
      id: "user-1",
      displayName: "User",
      ageGroup: null,
      guardianConsent: null,
    });
    expect(calls.map((c) => c.op)).toEqual(["select", "select"]);
    expect(calls[1]?.columns).not.toContain("age_group");
  });

  it("returns age fields when the columns exist", async () => {
    const { client, calls } = fakeClient({ hasAgeColumns: true });
    const profile = await findProfileById(client, "user-1");
    expect(profile?.ageGroup).toBe("18-plus");
    expect(calls).toHaveLength(1);
  });

  it("updates a legacy profile (displayName only) on the pre-0042 schema", async () => {
    const { client, calls } = fakeClient({ hasAgeColumns: false });
    const profile = await updateProfileById(client, "user-1", { display_name: "New Name" });
    expect(profile?.displayName).toBe("User");
    // First attempt includes the new columns in RETURNING; the retry uses legacy columns.
    expect(calls.map((c) => c.op)).toEqual(["update", "update"]);
    expect(calls[1]?.columns).not.toContain("age_group");
  });

  it("refuses an age-group save while the columns are missing, without leaking SQL", async () => {
    const { client } = fakeClient({ hasAgeColumns: false });
    await expect(
      updateProfileById(client, "user-1", { age_group: "18-plus" }),
    ).rejects.toMatchObject({ code: "AUTH_UNAVAILABLE", status: 503 });
    await expect(
      updateProfileById(client, "user-1", { age_group: "18-plus" }),
    ).rejects.not.toThrow(/age_group column/);
  });

  it("retries a legacy update when RETURNING rejects the age columns with PGRST204", async () => {
    // Some PostgREST versions reject an unknown column in the select list with
    // PGRST204 (schema cache) instead of 42703; the retry must still work.
    const calls: string[] = [];
    const maybeSingle = async (columns: string) => {
      calls.push(columns);
      if (columns.includes("age_group")) {
        return {
          data: null,
          error: {
            code: "PGRST204",
            message: "Could not find the 'age_group' column of 'profiles' in the schema cache",
          },
        };
      }
      return {
        data: {
          id: "user-1",
          display_name: "User",
          avatar_url: null,
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:00Z",
        },
        error: null,
      };
    };
    const client = {
      from: () => ({
        update: () => ({
          eq: () => ({
            select: (columns: string) => ({ maybeSingle: () => maybeSingle(columns) }),
          }),
        }),
      }),
    } as unknown as AppSupabaseClient;
    const profile = await updateProfileById(client, "user-1", { display_name: "New Name" });
    expect(profile?.displayName).toBe("User");
    expect(calls).toHaveLength(2);
    expect(calls[1]).not.toContain("age_group");
  });

  it("does not retry on an unrelated database error", async () => {
    const maybeSingle = vi.fn().mockResolvedValue({
      data: null,
      error: { code: "XX000", message: "boom" },
    });
    const eq = vi.fn().mockReturnValue({ maybeSingle });
    const select = vi.fn().mockReturnValue({ eq });
    const from = vi.fn().mockReturnValue({ select });
    const client = { from } as unknown as AppSupabaseClient;
    await expect(findProfileById(client, "user-1")).rejects.toMatchObject({ code: "INTERNAL_ERROR" });
    expect(select).toHaveBeenCalledTimes(1);
  });
});
