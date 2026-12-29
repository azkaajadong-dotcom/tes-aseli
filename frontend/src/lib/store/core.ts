import type {
  Blueprint,
  BlueprintSection,
  BlueprintSectionKey,
  ID,
  IdeaFields,
  Preferences,
  Project,
  ProjectVisibility,
  TintName,
  TracePrefix,
} from "./types";

/**
 * Helpers used by store actions. They call Date / crypto and must only run
 * inside event handlers or effects — never during render (Next 16 prerender rule).
 */

export function newId(): ID {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  // Non-secure contexts (e.g. LAN http) have no randomUUID.
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function isoDaysAgo(days: number, base = Date.now(), hour = 10): string {
  const d = new Date(base - days * 86_400_000);
  d.setHours(hour, (days * 17) % 60, 0, 0);
  return d.toISOString();
}

export const TRACE_PREFIXES: TracePrefix[] = ["IS", "REF", "EL", "TR", "C", "DEC", "T", "EV", "R", "O"];

export function emptyCounters(): Record<TracePrefix, number> {
  return Object.fromEntries(TRACE_PREFIXES.map((p) => [p, 0])) as Record<TracePrefix, number>;
}

/** Increments the project's counter and returns e.g. "REF-03". Mutates `project.counters`. */
export function nextTraceId(project: Pick<Project, "counters">, prefix: TracePrefix): string {
  const next = (project.counters[prefix] ?? 0) + 1;
  project.counters[prefix] = next;
  return `${prefix}-${String(next).padStart(2, "0")}`;
}

export const BLUEPRINT_SECTIONS: { key: BlueprintSectionKey; title: string; hint: string }[] = [
  { key: "description", title: "Project description", hint: "What the concept is, in a few sentences." },
  { key: "problem", title: "Problem background", hint: "The problem, who has it, and why it matters." },
  { key: "target-users", title: "Target users", hint: "Primary and secondary users, and what they need." },
  { key: "references", title: "References", hint: "Sources that influenced the concept, with attribution." },
  { key: "transformations", title: "Transformations", hint: "How references became the concept." },
  { key: "decisions", title: "Decision history", hint: "Key decisions, who made them and why." },
  { key: "testing", title: "Testing results", hint: "Tests run and what the evidence shows." },
  { key: "impact", title: "Impact analysis", hint: "Expected effects — label what is measured vs. assumed." },
  { key: "implementation", title: "Implementation plan", hint: "Steps, owners and timeline to build it." },
  { key: "risks", title: "Risks and limitations", hint: "What could go wrong and what is still unknown." },
];

export function defaultBlueprintSections(): BlueprintSection[] {
  return BLUEPRINT_SECTIONS.map(({ key, title }) => ({ key, title, content: "", status: "empty" }));
}

export function emptyBlueprint(title: string): Blueprint {
  return { title, sections: defaultBlueprintSections(), versions: [] };
}

export const EMPTY_IDEA: IdeaFields = {
  rawIdea: "",
  problem: "",
  targetUsers: "",
  expectedOutcome: "",
  limitations: "",
};

export const DEFAULT_PREFERENCES: Preferences = {
  sidebarCollapsed: false,
  assistantOpen: false,
  aiAssistantEnabled: true,
  notifications: {
    comments: true,
    decisions: true,
    invitations: true,
    community: true,
    productUpdates: false,
  },
};

export interface NewProjectInput {
  title: string;
  summary: string;
  kind: "individual" | "team";
  visibility: ProjectVisibility;
  tint: TintName;
  idea?: Partial<IdeaFields>;
}

export function createProjectRecord(input: NewProjectInput, ownerId: ID, at: string): Project {
  const idea: IdeaFields = { ...EMPTY_IDEA, ...input.idea };
  const hasIdea = Object.values(idea).some((v) => v.trim().length > 0);
  return {
    id: newId(),
    title: input.title.trim(),
    summary: input.summary.trim(),
    tint: input.tint,
    kind: input.kind,
    visibility: input.visibility,
    ownerId,
    isSample: false,
    archived: false,
    createdAt: at,
    updatedAt: at,
    members: [{ userId: ownerId, role: "owner", joinedAt: at }],
    invitations: [],
    idea,
    ideaVersions: hasIdea ? [{ ...idea, id: newId(), version: 1, createdAt: at, authorId: ownerId, note: "Initial idea" }] : [],
    analyses: [],
    references: [],
    elements: [],
    transformations: [],
    concepts: [],
    decisions: [],
    tests: [],
    evidence: [],
    evaluations: [],
    risks: [],
    outcomes: [],
    blueprint: emptyBlueprint(input.title.trim()),
    activity: [],
    comments: [],
    counters: emptyCounters(),
  };
}

const TINTS: TintName[] = ["sky", "lavender", "mint", "peach", "pink"];

/** Deterministic tint from a string (used for avatars / project marks). */
export function tintFor(seed: string): TintName {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return TINTS[Math.abs(hash) % TINTS.length];
}

export function handleFromName(name: string) {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 24) || "member"
  );
}

/**
 * Deep clone for Immer draft objects. `structuredClone` throws DataCloneError on
 * Immer proxies, so snapshots use a JSON round-trip instead (all store data is JSON).
 */
export function cloneData<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
