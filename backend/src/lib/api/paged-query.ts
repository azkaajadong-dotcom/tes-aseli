import { databaseError, errorCodeOf } from "@/lib/errors/database";

/**
 * Shared paged-query execution for Supabase/PostgREST list queries.
 *
 * PostgREST answers HTTP 416 with code PGRST103 when the requested offset is
 * past the last row (for example `page=5` on a list with 3 rows, or page 1 of
 * an empty list when pageSize > 0). That is a valid empty page, not a server
 * error. Every paginated repository function therefore goes through
 * `executePagedQuery`:
 *
 *  1. Run the query with the requested range (and `count: "exact"`).
 *  2. On success, return the rows and the exact total.
 *  3. On PGRST103, re-run the SAME query with an empty range
 *     (`range(0, -1)` — offset 0, limit 0; PostgREST returns 206 with
 *     `Content-Range: * / total` and zero rows) to obtain the accurate
 *     total, and return an empty page.
 *  4. Any other error is surfaced as a safe INTERNAL_ERROR via databaseError.
 *
 * Out-of-range pages are safe for every caller: `data` is `[]`, `meta.total`
 * and `meta.totalPages` stay accurate, and `meta.page` echoes the request.
 */

export interface PageWindow {
  from: number;
  to: number;
}

/** 1-based page -> inclusive PostgREST range [from, to]. */
export function pageWindow(page: number, pageSize: number): PageWindow {
  const from = (page - 1) * pageSize;
  return { from, to: from + pageSize - 1 };
}

export interface PostgrestPageResponse<Row> {
  data: Row[] | null;
  error: unknown;
  count: number | null;
}

/**
 * Minimal structural view of a PostgrestFilterBuilder: `range()` returns the
 * same mutable builder (filters are preserved), and awaiting it resolves the
 * `{ data, error, count }` response. The concrete builder's generic `then`
 * signature is not structurally assignable, so callers pass the builder and
 * it is narrowed here once.
 */
interface RangeableQuery<Row> {
  range(from: number, to: number): RangeableQuery<Row>;
  order(column: string, options?: { ascending?: boolean }): RangeableQuery<Row>;
  then(
    onfulfilled: (value: PostgrestPageResponse<Row>) => unknown,
    onrejected?: (reason: unknown) => unknown,
  ): PromiseLike<unknown>;
}

export interface PagedResult<Row> {
  rows: Row[];
  total: number;
}

export async function executePagedQuery<Row>(
  query: unknown,
  page: number,
  pageSize: number,
  operation: string,
): Promise<PagedResult<Row>> {
  const ranged = query as RangeableQuery<Row>;
  // Deterministic tiebreaker: every paged table has a primary key `id`.
  // PostgREST appends repeated .order() calls, so rows with equal primary
  // sort values (e.g. the same created_at) are always returned in a stable
  // order across requests/pages — offset pagination cannot duplicate or skip
  // tied rows. (A consistent snapshot across concurrent writes is still not
  // guaranteed; see executeAllPagesQuery.)
  ranged.order("id", { ascending: true });
  const { from, to } = pageWindow(page, pageSize);

  const first = (await ranged.range(from, to)) as PostgrestPageResponse<Row>;
  if (!first.error) {
    return { rows: first.data ?? [], total: first.count ?? 0 };
  }

  if (errorCodeOf(first.error) === "PGRST103") {
    // Empty range (offset 0, limit 0 -> range(0, -1) in postgrest-js): keeps
    // every filter intact and returns the exact total in the Content-Range
    // header with zero rows.
    const counted = (await ranged.range(0, -1)) as PostgrestPageResponse<Row>;
    if (counted.error) throw databaseError(operation, counted.error);
    return { rows: [], total: counted.count ?? 0 };
  }

  throw databaseError(operation, first.error);
}

/**
 * Largest page size requested per round trip. PostgREST enforces a server-side
 * `max_rows` ceiling (1000 in the local Supabase configuration); a request for
 * more is silently capped, which is why paging below advances by the number of
 * rows actually returned rather than by the requested size.
 */
export const PAGE_READ_SIZE = 1000;

export interface AllPagesResult<Row> {
  rows: Row[];
  /** Exact database total when reported by the server, else rows.length. */
  total: number;
  /** True when `maxRows` stopped the read before the end of the result set. */
  truncated: boolean;
}

/**
 * Read a complete (bounded) result set across several PostgREST pages.
 *
 * Used where a list is part of a single graph/aggregate response rather than
 * a page-number API (for example the creative lineage graph's edges): the
 * server-side `max_rows` ceiling would otherwise silently cut the result at
 * 1000 rows. The caller must order the query deterministically (for example
 * `created_at`, then `id`) and request `count: "exact"`.
 *
 * - Pages advance by the number of rows actually returned, so a server
 *   `max_rows` lower than `pageSize` is handled correctly.
 * - A PGRST103 on a later page (data shrunk between pages) ends the read with
 *   the rows already collected.
 * - Any other database error is propagated as a safe INTERNAL_ERROR; genuine
 *   failures are never turned into an empty/short list.
 * - When `maxRows` is reached before the end, `truncated: true` is reported so
 *   callers can surface it instead of presenting an incomplete result as
 *   complete.
 *
 * Snapshot limitation: PostgREST has no cross-request snapshot. If rows are
 * inserted or deleted between page requests, an offset-paged read can miss or
 * repeat rows (the deterministic `order(created_at, id)` from the caller makes
 * ties stable but cannot prevent shifts). The reported `total` is the last
 * exact count the server returned; callers must not treat the result as a
 * transactionally consistent snapshot under concurrent writes.
 */
export async function executeAllPagesQuery<Row>(
  query: unknown,
  operation: string,
  options: { maxRows?: number; pageSize?: number } = {},
): Promise<AllPagesResult<Row>> {
  const maxRows = Math.max(1, options.maxRows ?? 5000);
  const pageSize = Math.max(1, Math.min(options.pageSize ?? PAGE_READ_SIZE, PAGE_READ_SIZE));
  const ranged = query as RangeableQuery<Row>;
  // Deterministic tiebreaker in addition to the caller's ordering.
  ranged.order("id", { ascending: true });

  const rows: Row[] = [];
  let total: number | null = null;
  let offset = 0;

  while (rows.length < maxRows) {
    const requested = Math.min(pageSize, maxRows - rows.length);
    const res = (await ranged.range(offset, offset + requested - 1)) as PostgrestPageResponse<Row>;
    if (res.error) {
      if (errorCodeOf(res.error) === "PGRST103" && offset > 0) break;
      throw databaseError(operation, res.error);
    }
    if (typeof res.count === "number") total = res.count;

    const batch = res.data ?? [];
    for (const row of batch) {
      if (rows.length >= maxRows) break;
      rows.push(row);
    }
    offset += batch.length;

    if (batch.length === 0) break;
    if (total !== null && offset >= total) break;
    // Without a count, a short page means the end of the result set.
    if (total === null && batch.length < requested) break;
  }

  const knownTotal = Math.max(total ?? rows.length, rows.length);
  const truncated = rows.length < knownTotal || (rows.length >= maxRows && total === null);
  return { rows, total: knownTotal, truncated };
}
