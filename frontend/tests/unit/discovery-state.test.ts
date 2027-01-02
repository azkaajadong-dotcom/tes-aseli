import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SEARCH_DIRECTION_PREFIX,
  buildDiscoveryView,
  deriveQueryForRun,
  discoveryViewFromResponse,
  earlierRunCount,
  queryFromInstructions,
  reconcileDiscoveryView,
} from "../../src/lib/references/discovery-state";

function suggestion(id: string, runId: string, title = `Lead ${id}`) {
  return {
    id,
    projectId: "p1",
    ideaId: null,
    createdBy: "u1",
    discoveryRunId: runId,
    title,
    sourceType: "web",
    relevanceExplanation: "why",
    searchKeywords: ["kw"],
    whatToLookFor: "look",
    verificationSteps: ["verify"],
    createdAt: "2027-01-01T00:00:00Z",
  };
}

function run(id: string, createdAt: string, instructions: string | null, keywords: string[] = [], count = 2) {
  return {
    id,
    discoveryRunId: id,
    ideaId: null,
    createdAt,
    searchKeywords: keywords,
    instructions,
    requestedCount: count,
    suggestionCount: 0,
  };
}

const r1 = run("run-1", "2027-01-01T10:00:00Z", `${SEARCH_DIRECTION_PREFIX}stick ps/pc`, ["stick pc"]);
const r2 = run("run-2", "2027-01-01T11:00:00Z", `${SEARCH_DIRECTION_PREFIX}traditional craft local practice`, ["craft"]);
const r3 = run("run-3", "2027-01-01T12:00:00Z", null, ["nature biomimicry"]);

// Newest first, as returned by the aggregate loader / API.
const runs = [r3, r2, r1];
const suggestions = [
  suggestion("s31", "run-3"),
  suggestion("s32", "run-3"),
  suggestion("s21", "run-2"),
  suggestion("s22", "run-2"),
  suggestion("s11", "run-1"),
];

const details = { referenceSuggestions: suggestions, discoveryRuns: runs, latestDiscoveryRunId: "run-3" };

test("buildDiscoveryView returns only the leads of the requested run", () => {
  const v = buildDiscoveryView(details, "run-2");
  assert.ok(v);
  assert.equal(v.runId, "run-2");
  assert.deepEqual(
    v.suggestions.map((s) => s.id),
    ["s21", "s22"],
  );
  assert.equal(v.query, "traditional craft local practice");
  // No result from any other run is included (no mixing).
  assert.ok(v.suggestions.every((s) => s.discoveryRunId === "run-2"));
});

test("defaults to the latest run, not the whole history", () => {
  const v = buildDiscoveryView(details);
  assert.ok(v);
  assert.equal(v.runId, "run-3");
  assert.equal(v.suggestions.length, 2);
  assert.equal(v.query, "nature biomimicry");
});

test("keeps the latest run's leads even when an older run has more", () => {
  const v = buildDiscoveryView(details, "run-3");
  assert.ok(v);
  assert.equal(v.suggestions.length, 2);
  assert.notEqual(v.suggestions.length, suggestions.length);
});

test("a fresh search response is authoritative and replaces the previous view", () => {
  const fresh = discoveryViewFromResponse(
    { runId: "run-4", suggestions: [suggestion("s41", "run-4"), suggestion("s42", "run-4")], searchKeywords: ["new kw"] },
    "new query",
  );
  assert.equal(fresh.runId, "run-4");
  assert.equal(fresh.suggestions.length, 2);
  assert.equal(fresh.query, "new query");
  assert.equal(fresh.instructions, `${SEARCH_DIRECTION_PREFIX}new query`);
  assert.equal(fresh.fromHistory, false);
});

test("custom input after a preset (and preset after custom) shows only the new run", () => {
  // Preset search first (cross-industry hint), then a typed custom search.
  const preset = discoveryViewFromResponse(
    { runId: "run-preset", suggestions: [suggestion("sp", "run-preset")], searchKeywords: ["nature"] },
    "nature biomimicry how does nature",
  );
  const custom = discoveryViewFromResponse(
    { runId: "run-custom", suggestions: [suggestion("sc", "run-custom")], searchKeywords: ["custom"] },
    "my own custom direction",
  );
  assert.notEqual(preset.runId, custom.runId);
  assert.deepEqual(custom.suggestions.map((s) => s.id), ["sc"]);

  // After the mutation refreshes the aggregate, the new run is the latest and
  // the in-memory custom view (with the typed query) is kept — no mixing with
  // the preset run's leads.
  const refreshed = {
    referenceSuggestions: [suggestion("sc", "run-custom"), suggestion("sp", "run-preset")],
    discoveryRuns: [run("run-custom", "2027-01-01T11:00:00Z", null), run("run-preset", "2027-01-01T10:00:00Z", null)],
    latestDiscoveryRunId: "run-custom",
  };
  const kept = reconcileDiscoveryView(custom, refreshed);
  assert.equal(kept, custom);
  assert.deepEqual(kept?.suggestions.map((s) => s.id), ["sc"]);

  // And the reverse: preset selected after a custom run.
  const presetAgain = discoveryViewFromResponse(
    { runId: "run-preset-2", suggestions: [suggestion("sp2", "run-preset-2")], searchKeywords: ["craft"] },
    "traditional craft local practice",
  );
  assert.ok(presetAgain);
  const reconciledAgain = reconcileDiscoveryView(custom, {
    referenceSuggestions: [suggestion("sp2", "run-preset-2"), suggestion("sc", "run-custom")],
    discoveryRuns: [run("run-preset-2", "2027-01-01T12:00:00Z", null), run("run-custom", "2027-01-01T11:00:00Z", null)],
    latestDiscoveryRunId: "run-preset-2",
  });
  assert.notEqual(reconciledAgain?.runId, "run-custom");
  assert.equal(reconciledAgain?.runId, "run-preset-2");
  assert.deepEqual(reconciledAgain?.suggestions.map((s) => s.id), ["sp2"]);
});

test("after reload the latest stored run is shown (not history), with its query", () => {
  const reloaded = reconcileDiscoveryView(null, details);
  assert.ok(reloaded);
  assert.equal(reloaded.runId, "run-3");
  assert.equal(reloaded.fromHistory, true);
  assert.deepEqual(reloaded.suggestions.map((s) => s.id), ["s31", "s32"]);
  assert.equal(reloaded.query, "nature biomimicry");
});

test("reconcile switches to a newer run from another device but keeps the same run's view", () => {
  const current = discoveryViewFromResponse(
    { runId: "run-2", suggestions: [suggestion("s22", "run-2")], searchKeywords: ["craft"] },
    "traditional craft local practice",
  );
  // Same latest run -> keep the in-memory view (it carries the typed query).
  assert.equal(reconcileDiscoveryView(current, { ...details, latestDiscoveryRunId: "run-2" }), current);
  // Newer run exists -> switch to it, scoped to that run only.
  const switched = reconcileDiscoveryView(current, details);
  assert.equal(switched?.runId, "run-3");
  assert.deepEqual(switched?.suggestions.map((s) => s.id), ["s31", "s32"]);
});

test("a project with no discovery runs has no view (empty state)", () => {
  const empty = { referenceSuggestions: [], discoveryRuns: [], latestDiscoveryRunId: null };
  assert.equal(reconcileDiscoveryView(null, empty), null);
  assert.equal(buildDiscoveryView(empty), null);
});

test("a run with zero suggestions still yields a view so the empty-run state can show", () => {
  const zero = {
    referenceSuggestions: [],
    discoveryRuns: [run("run-empty", "2027-01-01T12:00:00Z", `${SEARCH_DIRECTION_PREFIX}tes`)],
    latestDiscoveryRunId: "run-empty",
  };
  const v = buildDiscoveryView(zero);
  assert.ok(v);
  assert.equal(v.suggestions.length, 0);
  assert.equal(v.query, "tes");
});

test("a stale run id that is not the latest returns null when unknown", () => {
  assert.equal(buildDiscoveryView(details, "run-unknown"), null);
});

test("query derivation strips the panel prefix and falls back to model keywords", () => {
  assert.equal(queryFromInstructions(`${SEARCH_DIRECTION_PREFIX}hello world`), "hello world");
  assert.equal(queryFromInstructions("  "), null);
  assert.equal(queryFromInstructions(null), null);
  assert.equal(deriveQueryForRun(r1), "stick ps/pc");
  assert.equal(deriveQueryForRun(r3), "nature biomimicry");
  assert.equal(deriveQueryForRun(null), null);
});

test("earlierRunCount reports how many older runs are kept in history", () => {
  assert.equal(earlierRunCount(runs, "run-3"), 2);
  assert.equal(earlierRunCount(runs, "run-1"), 2);
  assert.equal(earlierRunCount(runs, null), 3);
  assert.equal(earlierRunCount([], null), 0);
});

test("a fresh search heading equals the post-reload heading (no doubled prefix)", () => {
  // The panel sends instructions as "Search direction: <typed text>". The
  // store strips that prefix before building the view, so the heading shows
  // the typed text verbatim; the stored instruction re-adds the prefix once.
  const typed = "stick ps/pc";
  const instructionsFromPanel = `${SEARCH_DIRECTION_PREFIX}${typed}`;
  const stripped = queryFromInstructions(instructionsFromPanel);
  assert.equal(stripped, typed);

  const fresh = discoveryViewFromResponse(
    { runId: "run-9", suggestions: [suggestion("s9", "run-9")], searchKeywords: ["stick pc"] },
    stripped ?? "",
  );
  assert.equal(fresh.query, typed);
  assert.equal(fresh.instructions, `${SEARCH_DIRECTION_PREFIX}${typed}`);
  assert.equal(fresh.instructions?.match(/Search direction:/g)?.length, 1);

  // After reload, the stored instruction is read back to the same heading.
  const reloaded = deriveQueryForRun({ instructions: fresh.instructions, searchKeywords: [] });
  assert.equal(reloaded, fresh.query);
});
