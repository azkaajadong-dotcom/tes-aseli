import { describe, expect, it, vi } from "vitest";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import {
  insertIdeaAnalysis,
  insertProblemIdentificationAnalysis,
  insertIdeaDnaAnalysis,
  listIdeaAnalyses,
  listProblemIdentifications,
  listIdeaDnaAnalyses,
  findProblemIdentificationById,
  findIdeaDnaById,
} from "@/repositories/idea-analysis.repository";

/**
 * Unit tests for the shared idea_analyses repository (Phase 4B.2 additions).
 * A tiny fake query builder records the filters / payloads so we can assert
 * the analysis_type is forced on insert and every read is type-scoped (a
 * problem-identification row must never leak into idea-analysis listings and
 * vice versa).
 */

interface Recorded {
  insertPayload?: Record<string, unknown>;
  rpcName?: string;
  rpcParams?: Record<string, unknown>;
  filters: Array<[string, unknown]>;
  range?: [number, number];
  orders: Array<[string, { ascending: boolean }]>;
}

function makeFake(row: Record<string, unknown> | null, count = 1) {
  const recorded: Recorded = { filters: [], orders: [] };
  const select = vi.fn(() => builder);
  const insert = vi.fn((payload: Record<string, unknown>) => {
    recorded.insertPayload = payload;
    return builder;
  });
  const rpc = vi.fn((name: string, params?: Record<string, unknown>) => {
    // The insert RPC returns a single idea_analyses row (as postgrest-js
    // returns setof rows: an array); the follow-up read attaches the version.
    recorded.rpcName = name;
    recorded.rpcParams = params;
    const rows = row ? [row] : [];
    return {
      then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
        Promise.resolve({ data: rows, error: null }).then(resolve, reject),
    };
  });
  const eq = vi.fn((column: string, value: unknown) => {
    recorded.filters.push([column, value]);
    return builder;
  });
  const order = vi.fn((column: string, opts: { ascending: boolean }) => {
    recorded.orders.push([column, opts]);
    return builder;
  });
  const range = vi.fn((from: number, to: number) => {
    recorded.range = [from, to];
    return builder;
  });
  const single = vi.fn(() => Promise.resolve({ data: row, error: null }));
  const maybeSingle = vi.fn(() => Promise.resolve({ data: row, error: null }));
  const builder = {
    insert,
    select,
    eq,
    order,
    range,
    single,
    maybeSingle,
    then: (
      resolve: (v: unknown) => unknown,
      reject?: (e: unknown) => unknown,
    ) => Promise.resolve({ data: row ? [row] : [], error: null, count }).then(resolve, reject),
  };
  const from = vi.fn(() => builder);
  const client = { from, rpc } as unknown as AppSupabaseClient;
  return { client, recorded, from, insert, rpc, eq, order, range, select };
}

const dbRow = {
  id: "a1",
  project_id: "p1",
  idea_id: "i1",
  idea_version_id: "v1",
  created_by: "u1",
  analysis_type: "problem_identification",
  origin: "ai_suggestion",
  output: { coreProblem: "c" },
  prompt_id: "idea.problem_identification",
  prompt_version: "2.0.0",
  model_id: "m1",
  request_group_id: "g1",
  corrected: false,
  validation_status: "schema_validated",
  review_status: "unreviewed",
  reviewed_by: null,
  reviewed_at: null,
  created_at: "2026-01-01T00:00:00Z",
  idea_versions: { version_number: 1 },
};

const baseInput = {
  project_id: "p1",
  idea_id: "i1",
  idea_version_id: "v1",
  created_by: "u1",
  output: { coreProblem: "c" },
  prompt_id: "idea.problem_identification",
  prompt_version: "2.0.0",
  model_id: "m1",
  request_group_id: "g1",
  corrected: false,
};

describe("idea_analyses repository — type isolation (Phase 4B.2)", () => {
  it("insertProblemIdentificationAnalysis forces analysis_type=problem_identification and schema_validated", async () => {
    const fake = makeFake(dbRow);
    const mapped = await insertProblemIdentificationAnalysis(fake.client, baseInput);
    expect(fake.recorded.rpcName).toBe("persist_idea_analysis");
    expect(fake.recorded.rpcParams).toMatchObject({
      p_project_id: "p1",
      p_idea_id: "i1",
      p_idea_version_id: "v1",
      p_analysis_type: "problem_identification",
      p_prompt_id: "idea.problem_identification",
      p_prompt_version: "2.0.0",
      p_model_id: "m1",
      p_request_group_id: "g1",
      p_corrected: false,
    });
    expect(mapped.analysisType).toBe("problem_identification");
    expect(mapped.ideaVersionNumber).toBe(1);
    expect(mapped.validationStatus).toBe("schema_validated");
    expect(mapped.output).toEqual({ coreProblem: "c" });
  });

  it("insertIdeaAnalysis forces analysis_type=idea_analysis even if another type were passed", async () => {
    const fake = makeFake({ ...dbRow, analysis_type: "idea_analysis" });
    await insertIdeaAnalysis(fake.client, {
      ...baseInput,
      // a caller cannot smuggle another type through this older entry point
      analysis_type: "problem_identification",
    });
    expect(fake.recorded.rpcParams?.p_analysis_type).toBe("idea_analysis");
  });

  it("lists problem identifications filtered by analysis_type", async () => {
    const fake = makeFake(dbRow, 3);
    const result = await listProblemIdentifications(fake.client, "i1", {
      page: 2,
      pageSize: 2,
      order: "desc",
    });
    expect(fake.recorded.filters).toContainEqual(["idea_id", "i1"]);
    expect(fake.recorded.filters).toContainEqual(["analysis_type", "problem_identification"]);
    expect(fake.recorded.range).toEqual([2, 3]);
    // Primary order plus the deterministic `id` tiebreaker appended by executePagedQuery.
    expect(fake.recorded.orders).toEqual([
      ["created_at", { ascending: false }],
      ["id", { ascending: true }],
    ]);
    expect(result.total).toBe(3);
  });

  it("lists idea analyses filtered by analysis_type", async () => {
    const fake = makeFake({ ...dbRow, analysis_type: "idea_analysis" }, 1);
    await listIdeaAnalyses(fake.client, "i1", { page: 1, pageSize: 20, order: "asc" });
    expect(fake.recorded.filters).toContainEqual(["analysis_type", "idea_analysis"]);
    expect(fake.recorded.orders).toEqual([
      ["created_at", { ascending: true }],
      ["id", { ascending: true }],
    ]);
  });

  it("findProblemIdentificationById is type-scoped", async () => {
    const fake = makeFake(dbRow);
    await findProblemIdentificationById(fake.client, "i1", "a1");
    expect(fake.recorded.filters).toContainEqual(["idea_id", "i1"]);
    expect(fake.recorded.filters).toContainEqual(["analysis_type", "problem_identification"]);
    expect(fake.recorded.filters).toContainEqual(["id", "a1"]);
  });

  it("throws a safe INTERNAL_ERROR AppError on a database error", async () => {
    const client = {
      rpc: () => ({
        then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
          Promise.resolve({ data: null, error: { message: "db down", code: "XX000" } }).then(resolve, reject),
      }),
    } as unknown as AppSupabaseClient;
    await expect(insertProblemIdentificationAnalysis(client, baseInput)).rejects.toMatchObject({
      code: "INTERNAL_ERROR",
    });
  });

  it("insertIdeaDnaAnalysis forces analysis_type=idea_dna and schema_validated", async () => {
    const fake = makeFake({ ...dbRow, analysis_type: "idea_dna" });
    const mapped = await insertIdeaDnaAnalysis(fake.client, {
      ...baseInput,
      prompt_id: "idea.dna",
      prompt_version: "2.0.0",
      output: { corePurpose: "p" },
    });
    expect(fake.recorded.rpcParams).toMatchObject({
      p_analysis_type: "idea_dna",
      p_prompt_id: "idea.dna",
      p_prompt_version: "2.0.0",
    });
    expect(mapped.analysisType).toBe("idea_dna");
  });

  it("lists idea DNA filtered by analysis_type", async () => {
    const fake = makeFake({ ...dbRow, analysis_type: "idea_dna" }, 2);
    await listIdeaDnaAnalyses(fake.client, "i1", { page: 1, pageSize: 20, order: "desc" });
    expect(fake.recorded.filters).toContainEqual(["idea_id", "i1"]);
    expect(fake.recorded.filters).toContainEqual(["analysis_type", "idea_dna"]);
  });

  it("findIdeaDnaById is type-scoped", async () => {
    const fake = makeFake({ ...dbRow, analysis_type: "idea_dna" });
    await findIdeaDnaById(fake.client, "i1", "a1");
    expect(fake.recorded.filters).toContainEqual(["analysis_type", "idea_dna"]);
    expect(fake.recorded.filters).toContainEqual(["id", "a1"]);
  });
});
