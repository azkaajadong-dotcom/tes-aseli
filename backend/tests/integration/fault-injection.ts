import { randomUUID } from "node:crypto";
import type { Client } from "pg";

/**
 * Per-user persistence-failure injection for integration tests.
 *
 * Earlier, tests simulated an `idea_analyses` insert failure with a global
 * `REVOKE INSERT ... FROM authenticated`. That is shared database state: under
 * Vitest's parallel test-file execution, one file's revoke window breaks the
 * other file's legitimate inserts (and interleaved revoke/grant can leave the
 * privilege flipped).
 *
 * Instead we install a temporary BEFORE INSERT trigger on `idea_analyses` that
 * raises an exception ONLY when `new.created_by` equals the calling test's
 * user id. Other users' inserts (including tests running concurrently in
 * other workers) are unaffected. Trigger and function names include a random
 * suffix so parallel tests never collide, and both are dropped in `finally`.
 *
 * This touches only the local test database (TEST_DATABASE_URL) and must
 * never be used against a hosted project.
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Allowed table names for fault injection (identifiers, never user input). */
const FAULT_TABLES = new Set([
  "idea_analyses",
  "concept_generation_runs",
  "concepts",
  "assistant_queries",
  "reference_extractions",
  "reference_discovery_runs",
  "element_transformation_runs",
  "evaluation_suggestion_runs",
]);

/**
 * Install a temporary BEFORE INSERT trigger on `table` that raises only when
 * the new row's `created_by` equals `userId`. Other users' inserts (including
 * concurrent tests) are unaffected.
 */
export async function withCreatedByInsertFailure<T>(
  admin: Client,
  table: string,
  userId: string,
  fn: () => Promise<T>,
): Promise<T> {
  if (!FAULT_TABLES.has(table)) {
    throw new Error(`withCreatedByInsertFailure: unsupported table ${table}`);
  }
  if (!UUID_PATTERN.test(userId)) {
    throw new Error("withCreatedByInsertFailure requires a valid user UUID");
  }
  const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
  // Identifiers come from the allowlist above and a server-generated UUID.
  const functionName = `public.__test_fail_${table}_insert_${suffix}`;
  const triggerName = `__test_fail_${table}_insert_${suffix}`;

  await admin.query(
    `create function ${functionName}() returns trigger
     language plpgsql
     set search_path = ''
     as $$
     begin
       if new.created_by = '${userId}'::uuid then
         raise exception 'injected ${table} insert failure for test';
       end if;
       return new;
     end;
     $$`,
  );
  // Trigger functions need no EXECUTE grant to fire. Revoke the default
  // PUBLIC grant immediately so a concurrently running security assertion
  // ("no trigger function executable by anon/authenticated") never observes
  // this short-lived test helper.
  await admin.query(`revoke all on function ${functionName}() from public, anon, authenticated`);
  await admin.query(
    `create trigger ${triggerName} before insert on public.${table}
     for each row execute function ${functionName}()`,
  );

  try {
    return await fn();
  } finally {
    await admin.query(`drop trigger if exists ${triggerName} on public.${table}`).catch(() => {});
    await admin.query(`drop function if exists ${functionName}()`).catch(() => {});
  }
}

export async function withIdeaAnalysisInsertFailure<T>(
  admin: Client,
  userId: string,
  fn: () => Promise<T>,
): Promise<T> {
  return withCreatedByInsertFailure(admin, "idea_analyses", userId, fn);
}
