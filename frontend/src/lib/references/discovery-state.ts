/**
 * Reference-discovery result scoping.
 *
 * The backend stores every discovery run and its leads as an immutable
 * history (a project can accumulate many searches). The UI must show the
 * leads of ONE run — the newest run by default — never the union of all
 * historical suggestions. These pure helpers compute that view so the store
 * and the Discover panel agree and so the rules can be unit tested.
 */
import type {
  ReferenceDiscoveryRunDto,
  ReferenceSuggestionDto,
} from "@/lib/api/types";

/** Prefix the discover panel uses for the free-text search direction. */
export const SEARCH_DIRECTION_PREFIX = "Search direction: ";

export interface DiscoveryView {
  runId: string;
  /** Leads of exactly this run (newest-first order preserved). */
  suggestions: ReferenceSuggestionDto[];
  /** Keywords chosen by the model for this run. */
  searchKeywords: string[];
  /** The user's search direction stored with the run, if any. */
  instructions: string | null;
  /**
   * Text shown in the results heading: the user's query for a fresh search,
   * or a value derived from the stored run after a reload.
   */
  query: string | null;
  /** True when the view was rebuilt from stored history (reload / load). */
  fromHistory: boolean;
}

/** Strip the panel's "Search direction: " prefix from a stored instruction. */
export function queryFromInstructions(instructions: string | null): string | null {
  if (!instructions) return null;
  const trimmed = instructions.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith(SEARCH_DIRECTION_PREFIX)) {
    const rest = trimmed.slice(SEARCH_DIRECTION_PREFIX.length).trim();
    return rest || null;
  }
  return trimmed;
}

/** Derive the heading query for a stored run (after reload or a project load). */
export function deriveQueryForRun(
  run: Pick<ReferenceDiscoveryRunDto, "instructions" | "searchKeywords"> | null | undefined,
): string | null {
  if (!run) return null;
  const fromInstructions = queryFromInstructions(run.instructions);
  if (fromInstructions) return fromInstructions;
  const keywords = run.searchKeywords.map((k) => k.trim()).filter(Boolean);
  return keywords.length ? keywords.join(", ") : null;
}

/**
 * Build the view for a specific run from the aggregate's stored suggestions.
 * Returns null when the run id is unknown or the project has no run yet.
 */
export function buildDiscoveryView(
  details: {
    referenceSuggestions: ReferenceSuggestionDto[];
    discoveryRuns: ReferenceDiscoveryRunDto[];
    latestDiscoveryRunId: string | null;
  },
  runId: string | null = details.latestDiscoveryRunId,
): DiscoveryView | null {
  if (!runId) return null;
  const run = details.discoveryRuns.find((r) => r.discoveryRunId === runId) ?? null;
  if (!run && details.latestDiscoveryRunId !== runId) return null;
  return {
    runId,
    suggestions: details.referenceSuggestions.filter((s) => s.discoveryRunId === runId),
    searchKeywords: run?.searchKeywords ?? [],
    instructions: run?.instructions ?? null,
    query: deriveQueryForRun(run),
    fromHistory: true,
  };
}

/** View built directly from a fresh POST /discover response (authoritative). */
export function discoveryViewFromResponse(
  response: {
    runId: string;
    suggestions: ReferenceSuggestionDto[];
    searchKeywords: string[];
  },
  userQuery: string,
): DiscoveryView {
  const query = userQuery.trim();
  return {
    runId: response.runId,
    suggestions: response.suggestions,
    searchKeywords: response.searchKeywords,
    instructions: query ? `${SEARCH_DIRECTION_PREFIX}${query}` : null,
    query: query || null,
    fromHistory: false,
  };
}

/**
 * Reconcile the in-memory discovery view with a freshly loaded aggregate.
 *
 * - No stored runs -> null (empty state).
 * - The current view already points at the latest run -> keep it (it carries
 *   the user's typed query after a fresh search).
 * - A newer run exists (another device, reload, or a mutation refresh) ->
 *   switch to it, scoped to that run's leads only.
 */
export function reconcileDiscoveryView(
  current: DiscoveryView | null | undefined,
  details: {
    referenceSuggestions: ReferenceSuggestionDto[];
    discoveryRuns: ReferenceDiscoveryRunDto[];
    latestDiscoveryRunId: string | null;
  },
): DiscoveryView | null {
  const latest = details.latestDiscoveryRunId;
  if (!latest) return null;
  if (current && current.runId === latest) return current;
  return buildDiscoveryView(details, latest);
}

/** Number of stored runs older than the shown one (for a small history note). */
export function earlierRunCount(
  runs: ReferenceDiscoveryRunDto[],
  shownRunId: string | null,
): number {
  if (!shownRunId) return runs.length;
  return runs.filter((r) => r.discoveryRunId !== shownRunId).length;
}
