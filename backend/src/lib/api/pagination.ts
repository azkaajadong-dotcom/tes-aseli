import { z } from "zod";
import type { PaginationMeta } from "@/lib/api/handler";

/**
 * Shared pagination primitives for list endpoints.
 *
 * Every paginated list endpoint validates `page` / `pageSize` with these
 * schemas (page 1..MAX_PAGE, pageSize 1..MAX_PAGE_SIZE, defaults 1 / 20) and
 * returns `meta: { page, pageSize, total, totalPages }`.
 */
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
/**
 * Upper bound for `page`. Together with MAX_PAGE_SIZE this keeps the computed
 * PostgREST offset (<= 1e8) far inside bigint range, so a deep page is a
 * valid empty page instead of a database range error.
 */
export const MAX_PAGE = 1_000_000;

export const pageParamSchema = z.coerce
  .number()
  .int("Page must be an integer")
  .min(1, "Page must be at least 1")
  .max(MAX_PAGE, `Page must be at most ${MAX_PAGE}`)
  .default(1);

export const pageSizeParamSchema = z.coerce
  .number()
  .int("Page size must be an integer")
  .min(1, "Page size must be at least 1")
  .max(MAX_PAGE_SIZE, `Page size must be at most ${MAX_PAGE_SIZE}`)
  .default(DEFAULT_PAGE_SIZE);

export function toPaginationMeta(
  total: number,
  page: number,
  pageSize: number,
): PaginationMeta {
  return {
    page,
    pageSize,
    total,
    totalPages: pageSize > 0 ? Math.ceil(total / pageSize) : 0,
  };
}
