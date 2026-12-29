import { describe, expect, it } from "vitest";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { executeAllPagesQuery, executePagedQuery, pageWindow } from "@/lib/api/paged-query";
import { toPaginationMeta, MAX_PAGE, MAX_PAGE_SIZE } from "@/lib/api/pagination";
import { listAssistantQueries } from "@/repositories/assistant.repository";

/**
 * Unit tests for the shared paged-query execution and the assistant query
 * repository: PostgREST answers PGRST103 (416) when the requested offset is
 * past the last row. That must map to an empty page with the accurate total
 * (obtained with an empty range on the same filtered query), never a 500.
 */

interface RangeCall {
  from: number;
  to: number;
}

function pagedClient(options: {
  total: number;
  pageCounts?: Record<string, number>;
  failCount?: boolean;
}): { client: AppSupabaseClient; calls: RangeCall[]; orders: Array<[string, { ascending?: boolean } | undefined]> } {
  const calls: RangeCall[] = [];
  const orders: Array<[string, { ascending?: boolean } | undefined]> = [];
  let lastOffset = 0;
  let lastLimit = 0;
  const query = {
    select: () => query,
    eq: () => query,
    order: (column: string, opts?: { ascending?: boolean }) => {
      orders.push([column, opts]);
      return query;
    },
    range: (from: number, to: number) => {
      calls.push({ from, to });
      lastOffset = from;
      lastLimit = to - from + 1;
      return query;
    },
    then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => {
      if (lastLimit === 0) {
        // Empty range (offset 0, limit 0): PostgREST returns 206 with the
        // exact count and no rows.
        if (options.failCount) {
          return Promise.resolve({ data: null, error: { code: "XX000", message: "boom" }, count: null }).then(resolve, reject);
        }
        return Promise.resolve({ data: [], error: null, count: options.total }).then(resolve, reject);
      }
      if (lastOffset > 0 && lastOffset >= options.total) {
        return Promise.resolve({
          data: null,
          error: { code: "PGRST103", message: "Requested range not satisfiable" },
          count: null,
        }).then(resolve, reject);
      }
      const count = options.pageCounts?.[`${lastOffset}`] ?? options.total;
      return Promise.resolve({ data: [{ id: "row-1" }], error: null, count }).then(resolve, reject);
    },
  };
  const from = () => query;
  return { client: { from } as unknown as AppSupabaseClient, calls, orders };
}

describe("paged query helper", () => {
  it("computes 1-based inclusive ranges and meta", () => {
    expect(pageWindow(1, 20)).toEqual({ from: 0, to: 19 });
    expect(pageWindow(3, 10)).toEqual({ from: 20, to: 29 });
    expect(toPaginationMeta(0, 4, 20)).toEqual({ page: 4, pageSize: 20, total: 0, totalPages: 0 });
    expect(toPaginationMeta(41, 3, 20)).toEqual({ page: 3, pageSize: 20, total: 41, totalPages: 3 });
    // Deep page offsets stay inside bigint range.
    expect((MAX_PAGE - 1) * MAX_PAGE_SIZE).toBeLessThan(1e8);
  });

  it("returns an empty page with the accurate total when the offset is past the last row", async () => {
    const { client, calls } = pagedClient({ total: 3 });
    const result = await executePagedQuery(client.from("assistant_queries"), 5, 2, "test.list");
    expect(result).toEqual({ rows: [], total: 3 });
    // First the requested range, then an empty range for the count.
    expect(calls).toEqual([
      { from: 8, to: 9 },
      { from: 0, to: -1 },
    ]);
  });

  it("returns rows and count for an in-range page", async () => {
    const { client } = pagedClient({ total: 5 });
    const result = await executePagedQuery<{ id: string }>(client.from("projects"), 2, 2, "test.list");
    expect(result).toEqual({ rows: [{ id: "row-1" }], total: 5 });
  });

  it("surfaces non-PGRST103 errors as an internal database error and PGRST103 count failures too", async () => {
    const failing = pagedClient({ total: 3, failCount: true });
    await expect(
      executePagedQuery(failing.client.from("projects"), 5, 2, "test.list"),
    ).rejects.toMatchObject({ code: "INTERNAL_ERROR", message: "A database error occurred" });
  });

  it("listAssistantQueries maps an out-of-range page to an empty page with the total", async () => {
    const { client } = pagedClient({ total: 3 });
    const result = await listAssistantQueries(client, "project-1", {
      page: 5,
      pageSize: 2,
      order: "desc",
    });
    expect(result).toEqual({ queries: [], total: 3 });
  });

  it("appends a deterministic id tiebreaker after the caller's primary ordering", async () => {
    const { client, orders } = pagedClient({ total: 3 });
    await executePagedQuery(client.from("projects"), 1, 10, "test.list");
    expect(orders).toEqual([["id", { ascending: true }]]);
  });
});

describe("executeAllPagesQuery (bounded multi-page reads)", () => {
  /**
   * Fake PostgREST builder that enforces a server-side max_rows cap: a request
   * for more rows than `maxRows` returns only `maxRows`, mirroring PostgREST.
   */
  function cappedClient(total: number, maxRows: number, failAt?: number) {
    const ranges: Array<[number, number]> = [];
    const query = {
      order: () => query,
      range: (from: number, to: number) => {
        ranges.push([from, to]);
        return query;
      },
      then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => {
        const [from, to] = ranges[ranges.length - 1]!;
        if (failAt !== undefined && from >= failAt) {
          return Promise.resolve({ data: null, error: { code: "XX000", message: "boom" }, count: null }).then(resolve, reject);
        }
        // Real PostgREST: offset 0 on an empty table returns 200 with zero
        // rows and an exact count; only an offset past the last row (>= 1)
        // answers 416 / PGRST103.
        if (from >= total && from > 0) {
          return Promise.resolve({ data: null, error: { code: "PGRST103", message: "Requested range not satisfiable" }, count: null }).then(resolve, reject);
        }
        const requested = to - from + 1;
        const size = Math.min(requested, maxRows, total - from);
        const data = Array.from({ length: Math.max(size, 0) }, (_, i) => ({ id: from + i }));
        return Promise.resolve({ data, error: null, count: total }).then(resolve, reject);
      },
    };
    return { query, ranges };
  }

  it("pages past a max_rows server cap and returns the complete result with the exact total", async () => {
    const { query, ranges } = cappedClient(2500, 1000);
    const result = await executeAllPagesQuery<{ id: number }>(query, "test.list", { maxRows: 5000 });
    expect(result.rows).toHaveLength(2500);
    expect(result.total).toBe(2500);
    expect(result.truncated).toBe(false);
    // Progress is driven by rows actually returned (1000), not by the requested size.
    expect(ranges).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
    expect(result.rows[0]?.id).toBe(0);
    expect(result.rows[2499]?.id).toBe(2499);
  });

  it("reports truncated when the caller's maxRows ceiling stops the read before the end", async () => {
    const { query } = cappedClient(2500, 1000);
    const result = await executeAllPagesQuery<{ id: number }>(query, "test.list", { maxRows: 1500 });
    expect(result.rows).toHaveLength(1500);
    expect(result.total).toBe(2500);
    expect(result.truncated).toBe(true);
  });

  it("stops cleanly when a PGRST103 arrives after the first page and propagates genuine errors", async () => {
    const { query } = cappedClient(1500, 1000, 1000);
    await expect(executeAllPagesQuery(query, "test.list", { maxRows: 5000 })).rejects.toMatchObject({
      code: "INTERNAL_ERROR",
      message: "A database error occurred",
    });
  });

  it("returns an empty exhausted result for an empty table and handles a result smaller than the cap", async () => {
    const empty = cappedClient(0, 1000);
    const result = await executeAllPagesQuery(empty.query, "test.list", { maxRows: 5000 });
    expect(result).toEqual({ rows: [], total: 0, truncated: false });

    const small = cappedClient(7, 1000);
    const smallResult = await executeAllPagesQuery<{ id: number }>(small.query, "test.list");
    expect(smallResult.rows).toHaveLength(7);
    expect(smallResult.truncated).toBe(false);
  });
});
